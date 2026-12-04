"""Agent verification pass: check rule summaries against collected official statute texts.

Follows Stage 9 rules:
- Verifies template rules (``rule.template == True``) FIRST.
- Checks each rule ONLY against its own jurisdiction's collected statute text.
- Enforces verbatim quote verification in code (``quote in statute.text``).
- ``supports`` + verbatim quote -> ``verified`` (``checked_by: agent``) in ``verification.yaml``.
- ``contradicts`` -> logged to ``REVIEW.md`` for owner review; NEVER auto-corrected.
- ``cannot_tell`` (or unverified quote) -> stays ``unverified``.
- Pre-estimates tokens and hard-stops before cumulative spend exceeds $3.00.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections.abc import Sequence
from datetime import date
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from engine.llm import GroqLLM, LLMClient, Message  # noqa: E402
from engine.llm.groq import estimate_cost_usd  # noqa: E402
from engine.packs import Pack, Rule, StatuteDocument, load_pack  # noqa: E402
from engine.pipeline.llm_helpers import call_structured_llm  # noqa: E402

HARD_MAX_BUDGET_USD = 3.00
MIN_VERBATIM_QUOTE_CHARS = 20
MAX_STATUTE_CONTEXT_CHARS = 24_000
ESTIMATED_OUTPUT_TOKENS_PER_RULE = 220

VERIFY_SYSTEM_PROMPT = """You are a careful legal-text verification assistant.
Given ONE state landlord-tenant rule summary and the official statute text(s)
collected for that SAME state, decide whether the provided statute text supports
the rule summary.

Strict rules:
1. Judge ONLY from the provided statute text. Never use outside memory or another
   state's law.
2. Answer `verdict`:
   - `"supports"` ONLY if the provided statute text actually supports every key
     substantive claim in the rule summary (exact day counts, deposit multiples,
     notice periods, remedies such as rent withholding vs repair-and-deduct,
     retaliation presumption periods, etc.).
   - `"contradicts"` if the statute text clearly disagrees with a factual claim in
     the rule summary (for example, a different day count, a different deposit cap,
     the statute does NOT authorize withholding rent when the rule claims it does,
     or the cited section is about an unrelated topic).
   - `"cannot_tell"` if the provided text is incomplete, ambiguous, omits the
     subsection needed, or does not clearly address the rule's claim.
3. For `"supports"` and `"contradicts"`, copy `supporting_quote` WORD FOR WORD
   (character-for-character, verbatim) from the provided statute text, at least 25
   characters long, proving your verdict. Set `statute_ref` to the exact
   `STATUTE_REF` header containing that quote.
4. When `verdict` is `"contradicts"`, also write `proposed_replacement`: one plain-English
   replacement sentence built ONLY from the quoted statute text (so a human reviewer can
   approve it directly). Leave `proposed_replacement` empty for `"supports"` or `"cannot_tell"`.
5. Be especially skeptical of template rules (such as generic "may withhold rent or
   repair and deduct", "30 days' notice", "6 months retaliation presumption", or
   "specific written disclosures"). If the statute only permits repair-and-deduct
   and does NOT permit rent withholding, or has a different deadline, answer
   `"contradicts"`.

Return ONLY valid JSON matching the schema."""


class VerificationVerdict(BaseModel):
    """Structured JSON verdict returned by the verification LLM call."""

    verdict: Literal["supports", "contradicts", "cannot_tell"]
    statute_ref: str = ""
    supporting_quote: str = ""
    proposed_replacement: str = ""
    reason: str = Field(min_length=1)


def find_verbatim_quote(quote: str, statute_text: str) -> str | None:
    """Return the exact substring in ``statute_text`` matching ``quote``, or ``None``.

    Requires at least ``MIN_VERBATIM_QUOTE_CHARS`` characters so trivial fragments
    cannot pass. Guarantees that any returned string satisfies ``result in statute_text``.
    """
    cleaned = quote.strip().strip('"').strip("'").strip()
    if len(cleaned) < MIN_VERBATIM_QUOTE_CHARS:
        return None
    if cleaned in statute_text:
        return cleaned

    tokens = cleaned.split()
    if not tokens:
        return None
    pattern = r"\s+".join(re.escape(tok) for tok in tokens)
    match = re.search(pattern, statute_text)
    if match is None:
        return None
    exact_slice = statute_text[match.start() : match.end()]
    if len(exact_slice) < MIN_VERBATIM_QUOTE_CHARS:
        return None
    return exact_slice


def _truncate_statute_for_prompt(text: str, rule_text: str, max_chars: int) -> str:
    """Keep full statute if <= max_chars; otherwise select high-overlap windows."""
    if len(text) <= max_chars:
        return text
    keywords = {
        tok
        for tok in re.findall(r"[a-zA-Z]{4,}|\d+", rule_text.lower())
        if tok not in {"that", "this", "with", "from", "under", "state", "landlord", "tenant"}
    }
    paragraphs = text.split("\n")
    scored: list[tuple[int, int, str]] = []
    for idx, para in enumerate(paragraphs):
        lower = para.lower()
        hits = sum(1 for kw in keywords if kw in lower)
        scored.append((hits, idx, para))

    # Always include the opening section heading plus top-matching paragraphs in document order.
    selected_indices: set[int] = set(range(min(6, len(paragraphs))))
    budget = sum(len(paragraphs[i]) + 1 for i in selected_indices)
    for hits, idx, para in sorted(scored, key=lambda item: (-item[0], item[1])):
        if idx in selected_indices:
            continue
        if budget + len(para) + 1 > max_chars:
            continue
        selected_indices.add(idx)
        budget += len(para) + 1
        if hits == 0 and budget > max_chars * 0.8:
            break

    return "\n".join(paragraphs[i] for i in sorted(selected_indices))


def _format_rule_statutes(
    rule: Rule, statutes: dict[str, StatuteDocument]
) -> tuple[str, list[StatuteDocument]]:
    """Build prompt text for all collected statute documents referenced by ``rule``."""
    docs = [statutes[ref] for ref in rule.statute_refs if ref in statutes]
    if not docs:
        return "", []
    per_doc_budget = max(4000, MAX_STATUTE_CONTEXT_CHARS // len(docs))
    blocks: list[str] = []
    for doc in docs:
        snippet = _truncate_statute_for_prompt(doc.text, rule.text or "", per_doc_budget)
        blocks.append(
            f"=== STATUTE_REF: {doc.statute_ref} ===\n"
            f"CITATION: {doc.citation}\n"
            f"SOURCE_URL: {doc.source_url}\n"
            f"TEXT:\n{snippet}"
        )
    return "\n\n".join(blocks), docs


def estimate_verification_cost(
    rules: list[Rule],
    statutes: dict[str, StatuteDocument],
    *,
    model_name: str,
) -> tuple[int, int, float]:
    """Estimate (prompt_tokens, completion_tokens, cost_usd) for verifying ``rules``."""
    total_prompt_chars = 0
    verifiable_count = 0
    for rule in rules:
        if rule.is_inactive or rule.verification.status in ("verified", "corrected", "superseded"):
            continue
        statute_block, docs = _format_rule_statutes(rule, statutes)
        if not docs:
            continue
        verifiable_count += 1
        total_prompt_chars += (
            len(VERIFY_SYSTEM_PROMPT) + len(rule.text or "") + len(statute_block) + 300
        )

    est_prompt_tokens = max(0, total_prompt_chars // 4)
    est_completion_tokens = verifiable_count * ESTIMATED_OUTPUT_TOKENS_PER_RULE
    est_cost = estimate_cost_usd(model_name, est_prompt_tokens, est_completion_tokens)
    # Fallback conservative pricing if unknown model
    if est_cost is None:
        est_cost = (
            (est_prompt_tokens / 1_000_000) * 0.25
            + (est_completion_tokens / 1_000_000) * 0.80
        )
    return est_prompt_tokens, est_completion_tokens, round(est_cost, 6)


def _load_json(path: Path, default: Any) -> Any:
    if not path.is_file():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def _load_verification_yaml(path: Path) -> dict[str, dict[str, Any]]:
    if not path.is_file():
        return {}
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if isinstance(data, dict) and isinstance(data.get("rules"), dict):
        return {str(k): dict(v) for k, v in data["rules"].items() if isinstance(v, dict)}
    return {}


def _save_verification_yaml(path: Path, records: dict[str, dict[str, Any]]) -> None:
    header = (
        "# What has been checked against the law, rule by rule.\n"
        "#\n"
        "# Kept apart from rules/ so regenerating the rules cannot erase it.\n"
        "# A rule with no entry here is unverified. That is the default on purpose.\n"
        '# "verified" and "corrected" need a source_url and a quote that appears word\n'
        "# for word in the collected statute text (a test enforces this).\n\n"
    )
    body = yaml.safe_dump(
        {"rules": dict(sorted(records.items()))},
        allow_unicode=True,
        sort_keys=True,
        width=120,
    )
    path.write_text(header + body, encoding="utf-8")


def _write_review_md(review_path: Path, ledger: dict[str, dict[str, Any]]) -> None:
    """Render all contradicted rules from ``ledger`` into ``packs/full/REVIEW.md``."""
    contradictions = [
        (rid, item)
        for rid, item in sorted(ledger.items())
        if item.get("verdict") == "contradicts"
    ]
    lines = [
        "# Rules Contradicted by Collected Statute Text (Owner Review Required)",
        "",
        "These rules were NOT auto-corrected. Every item below was flagged as",
        "`contradicts` when compared against its own jurisdiction's official statute text.",
        "",
        f"Total contradicted rules: **{len(contradictions)}**",
        "",
    ]
    for rid, item in contradictions:
        tmpl = "Yes (`template: true`)" if item.get("template") else "No"
        proposed = str(item.get("proposed_replacement") or "").strip()
        lines.extend(
            [
                f"## `{rid}` ({item.get('jurisdiction', '')})",
                f"- **Template rule:** {tmpl}",
                f"- **Rule text:** {item.get('rule_text', '')}",
                f"- **Rule citation:** {item.get('citation', '')}",
                f"- **Reason:** {item.get('reason', '')}",
                f"- **Statute quote:** > {item.get('quote', '')}",
                f"- **Proposed replacement:** {proposed or '(pending)'}",
                f"- **Official URL:** {item.get('source_url', '')}",
                "",
            ]
        )
    review_path.write_text("\n".join(lines), encoding="utf-8")


def _write_template_report(
    out_path: Path,
    pack: Pack,
    records: dict[str, dict[str, Any]],
    ledger: dict[str, dict[str, Any]],
) -> None:
    """Write per-template-sentence verification breakdown to TEMPLATE_VERIFICATION.md."""
    by_sentence: dict[str, dict[str, list[str]]] = {}
    for code, rules in sorted(pack.rules.items()):
        for rule in rules:
            if not rule.template:
                continue
            bucket = by_sentence.setdefault(
                (rule.text or "").strip(),
                {"supported": [], "contradicted": [], "unverified": []},
            )
            status = records.get(rule.id, {}).get("status", rule.verification.status)
            verdict = ledger.get(rule.id, {}).get("verdict")
            if status in ("verified", "corrected"):
                bucket["supported"].append(code)
            elif verdict == "contradicts":
                bucket["contradicted"].append(code)
            else:
                bucket["unverified"].append(code)

    lines = [
        "# Template Rule Verification Summary",
        "",
        "| Template sentence | Supported | Contradicted | Unverified / Not checked |",
        "|---|---|---|---|",
    ]
    for sentence, counts in sorted(
        by_sentence.items(),
        key=lambda kv: -(
            len(kv[1]["supported"])
            + len(kv[1]["contradicted"])
            + len(kv[1]["unverified"])
        ),
    ):
        sup = ", ".join(sorted(set(counts["supported"]))) or "—"
        con = ", ".join(sorted(set(counts["contradicted"]))) or "—"
        unv = ", ".join(sorted(set(counts["unverified"]))) or "—"
        safe_s = sentence.replace("|", "\\|")
        lines.append(f"| {safe_s} | {sup} | {con} | {unv} |")
    out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def verify_rules(
    *,
    pack_path: Path,
    jurisdictions: list[str] | None = None,
    llm: LLMClient | None = None,
    max_budget_usd: float = HARD_MAX_BUDGET_USD,
    estimate_only: bool = False,
    template_only: bool = False,
    today: date | None = None,
) -> dict[str, Any]:
    """Run the agent verification pass over ``pack_path`` under the $3 spend limit."""
    budget_cap = min(max_budget_usd, HARD_MAX_BUDGET_USD)
    pack = load_pack(pack_path)
    verification_path = pack_path / "verification.yaml"
    ledger_path = pack_path / "verification-ledger.json"
    spend_path = pack_path / ".verify_spend.json"
    review_path = pack_path / "REVIEW.md"
    template_report_path = pack_path / "TEMPLATE_VERIFICATION.md"

    records = _load_verification_yaml(verification_path)
    ledger: dict[str, dict[str, Any]] = _load_json(ledger_path, {})
    spend_state: dict[str, Any] = _load_json(
        spend_path,
        {"total_cost_usd": 0.0, "total_prompt_tokens": 0, "total_completion_tokens": 0, "calls": 0},
    )

    target_codes = (
        [c.strip().upper() for c in jurisdictions]
        if jurisdictions
        else sorted(pack.rules.keys())
    )

    # Collect pending rules, ALWAYS ordering template rules first!
    pending: list[tuple[str, Rule]] = []
    for code in target_codes:
        for rule in pack.rules.get(code, []):
            if rule.is_inactive:
                continue
            existing_status = records.get(rule.id, {}).get("status", rule.verification.status)
            if existing_status in ("verified", "corrected", "superseded"):
                continue
            if template_only and not rule.template:
                continue
            if not rule.statute_refs:
                continue
            pending.append((code, rule))

    pending.sort(key=lambda item: (not item[1].template, item[0], item[1].id))

    model_name = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b")
    est_in, est_out, est_cost = estimate_verification_cost(
        [r for _, r in pending],
        pack.statutes,
        model_name=model_name,
    )
    spent_so_far = float(spend_state.get("total_cost_usd", 0.0))
    projected = round(spent_so_far + est_cost, 6)
    print(
        f"Verification estimate: {len(pending)} rules "
        f"({sum(1 for _, r in pending if r.template)} template), "
        f"~{est_in:,} in / ~{est_out:,} out tokens, "
        f"est=${est_cost:.4f}, spent=${spent_so_far:.4f}, projected=${projected:.4f} "
        f"(cap=${budget_cap:.2f})"
    )

    if projected > budget_cap:
        raise RuntimeError(
            f"Projected verification spend (${projected:.4f}) exceeds cap (${budget_cap:.2f}); "
            "stopping before making model calls."
        )

    if estimate_only or not pending:
        _write_review_md(review_path, ledger)
        _write_template_report(template_report_path, pack, records, ledger)
        return {
            "checked": 0,
            "verified": 0,
            "contradicted": 0,
            "unverified": 0,
            "estimated_cost_usd": est_cost,
            "total_spend_usd": spent_so_far,
        }

    active_llm = llm if llm is not None else GroqLLM()
    checked_date = (today or date.today()).isoformat()
    verified_count = 0
    contradicted_count = 0
    unverified_count = 0

    for code, rule in pending:
        if float(spend_state.get("total_cost_usd", 0.0)) >= budget_cap:
            print(f"Reached spend cap (${budget_cap:.2f}); stopping cleanly.", file=sys.stderr)
            break

        statute_block, docs = _format_rule_statutes(rule, pack.statutes)
        if not docs:
            continue

        user_prompt = (
            f"JURISDICTION: {code} ({pack.jurisdiction_name(code)})\n"
            f"RULE_ID: {rule.id}\n"
            f"TEMPLATE_RULE: {rule.template}\n"
            f"RULE_CITATION: {rule.citation or 'None'}\n"
            f"RULE_SUMMARY: {rule.text}\n\n"
            f"OFFICIAL STATUTE TEXT(S) FOR {code}:\n{statute_block}"
        )
        messages = [
            Message(role="system", content=VERIFY_SYSTEM_PROMPT),
            Message(role="user", content=user_prompt),
        ]

        try:
            verdict_obj, responses = call_structured_llm(
                active_llm,
                messages,
                VerificationVerdict,
                step_name=f"verify:{rule.id}",
            )
        except Exception as exc:
            ledger[rule.id] = {
                "jurisdiction": code,
                "template": rule.template,
                "rule_text": rule.text,
                "citation": rule.citation,
                "verdict": "cannot_tell",
                "reason": f"Verification call failed: {type(exc).__name__}",
                "quote": "",
                "source_url": docs[0].source_url,
                "checked_on": checked_date,
            }
            unverified_count += 1
            continue

        # Update spend tracking immediately after every call.
        for resp in responses:
            in_tok = resp.prompt_tokens
            out_tok = resp.completion_tokens
            call_cost = estimate_cost_usd(resp.model, in_tok, out_tok) or 0.0
            spend_state["total_prompt_tokens"] = (
                int(spend_state.get("total_prompt_tokens", 0)) + in_tok
            )
            spend_state["total_completion_tokens"] = (
                int(spend_state.get("total_completion_tokens", 0)) + out_tok
            )
            spend_state["total_cost_usd"] = round(
                float(spend_state.get("total_cost_usd", 0.0)) + call_cost, 6
            )
            spend_state["calls"] = int(spend_state.get("calls", 0)) + 1

        # Match verbatim quote against ONLY this jurisdiction's collected docs for this rule.
        matched_doc: StatuteDocument | None = None
        verbatim_quote: str | None = None
        ordered_docs = sorted(
            docs,
            key=lambda d: 0 if d.statute_ref == verdict_obj.statute_ref.strip() else 1,
        )
        for doc in ordered_docs:
            exact = find_verbatim_quote(verdict_obj.supporting_quote, doc.text)
            if exact is not None:
                matched_doc = doc
                verbatim_quote = exact
                break

        if (
            verdict_obj.verdict == "supports"
            and matched_doc is not None
            and verbatim_quote is not None
        ):
            records[rule.id] = {
                "status": "verified",
                "checked_by": "agent",
                "checked_on": checked_date,
                "source_url": matched_doc.source_url,
                "quote": verbatim_quote,
            }
            ledger[rule.id] = {
                "jurisdiction": code,
                "template": rule.template,
                "rule_text": rule.text,
                "citation": rule.citation,
                "verdict": "supports",
                "reason": verdict_obj.reason,
                "quote": verbatim_quote,
                "source_url": matched_doc.source_url,
                "checked_on": checked_date,
            }
            verified_count += 1
        elif verdict_obj.verdict == "contradicts":
            doc_for_url = matched_doc or ordered_docs[0]
            ledger[rule.id] = {
                "jurisdiction": code,
                "template": rule.template,
                "rule_text": rule.text,
                "citation": rule.citation,
                "verdict": "contradicts",
                "reason": verdict_obj.reason,
                "quote": verbatim_quote or verdict_obj.supporting_quote.strip(),
                "quote_verified": verbatim_quote is not None,
                "proposed_replacement": verdict_obj.proposed_replacement.strip(),
                "source_url": doc_for_url.source_url,
                "checked_on": checked_date,
            }
            contradicted_count += 1
        else:
            reason = verdict_obj.reason
            if verdict_obj.verdict == "supports" and verbatim_quote is None:
                reason = f"Quote did not appear verbatim in statute text ({verdict_obj.reason})"
            ledger[rule.id] = {
                "jurisdiction": code,
                "template": rule.template,
                "rule_text": rule.text,
                "citation": rule.citation,
                "verdict": "cannot_tell",
                "reason": reason,
                "quote": "",
                "source_url": ordered_docs[0].source_url,
                "checked_on": checked_date,
            }
            unverified_count += 1

        # Checkpoint after every rule so no progress or spend is ever lost.
        _save_verification_yaml(verification_path, records)
        ledger_path.write_text(
            json.dumps(ledger, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )
        spend_path.write_text(json.dumps(spend_state, indent=2) + "\n", encoding="utf-8")

    _write_review_md(review_path, ledger)
    _write_template_report(template_report_path, pack, records, ledger)

    summary = {
        "checked": verified_count + contradicted_count + unverified_count,
        "verified": verified_count,
        "contradicted": contradicted_count,
        "unverified": unverified_count,
        "total_spend_usd": float(spend_state.get("total_cost_usd", 0.0)),
    }
    print(
        f"Verification complete: verified={verified_count}, contradicted={contradicted_count}, "
        f"unverified={unverified_count}, cumulative_spend=${summary['total_spend_usd']:.4f}"
    )
    return summary


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify rule summaries against official statute texts."
    )
    parser.add_argument("--pack-path", type=Path, default=REPO_ROOT / "packs" / "full")
    parser.add_argument(
        "--jurisdiction",
        action="append",
        help="Jurisdiction code(s) to verify (repeatable; default: all).",
    )
    parser.add_argument("--estimate-only", action="store_true")
    parser.add_argument("--template-only", action="store_true")
    parser.add_argument("--max-budget-usd", type=float, default=HARD_MAX_BUDGET_USD)
    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        verify_rules(
            pack_path=args.pack_path,
            jurisdictions=args.jurisdiction,
            max_budget_usd=args.max_budget_usd,
            estimate_only=args.estimate_only,
            template_only=args.template_only,
        )
    except Exception as exc:
        print(f"Verification stopped: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
