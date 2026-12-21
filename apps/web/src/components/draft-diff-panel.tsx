"use client";

import { useMemo } from "react";
import styles from "./draft-diff-panel.module.css";

interface DiffLine {
  type: "unchanged" | "added" | "removed";
  text: string;
}

interface DiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
}

function splitLines(text: string): string[] {
  if (text.length === 0) return [];
  return text.replace(/\r\n/g, "\n").split("\n");
}

function computeLineDiff(originalText: string, currentText: string): DiffResult {
  const originalLines = splitLines(originalText);
  const currentLines = splitLines(currentText);

  if (originalText === currentText) {
    return {
      lines: originalLines.map((text) => ({ type: "unchanged", text })),
      added: 0,
      removed: 0,
    };
  }

  const m = originalLines.length;
  const n = currentLines.length;

  // Fallback for very large texts to avoid quadratic memory/time spikes
  if (m * n > 250000) {
    const lines: DiffLine[] = [
      ...originalLines.map((text) => ({ type: "removed" as const, text })),
      ...currentLines.map((text) => ({ type: "added" as const, text })),
    ];
    return { lines, added: n, removed: m };
  }

  // Build LCS DP table
  const dp: Uint32Array[] = Array.from(
    { length: m + 1 },
    () => new Uint32Array(n + 1)
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (originalLines[i] === currentLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let added = 0;
  let removed = 0;

  while (i < m && j < n) {
    if (originalLines[i] === currentLines[j]) {
      lines.push({ type: "unchanged", text: originalLines[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ type: "removed", text: originalLines[i] });
      removed += 1;
      i += 1;
    } else {
      lines.push({ type: "added", text: currentLines[j] });
      added += 1;
      j += 1;
    }
  }

  while (i < m) {
    lines.push({ type: "removed", text: originalLines[i] });
    removed += 1;
    i += 1;
  }

  while (j < n) {
    lines.push({ type: "added", text: currentLines[j] });
    added += 1;
    j += 1;
  }

  return { lines, added, removed };
}

export function DraftDiffPanel({
  originalText,
  currentText,
}: {
  originalText: string;
  currentText: string;
}) {
  const diff = useMemo(
    () => computeLineDiff(originalText, currentText),
    [originalText, currentText]
  );

  const hasChanges = diff.added > 0 || diff.removed > 0;

  return (
    <div
      aria-label="Comparação de alterações do rascunho"
      className={styles.diffPanel}
      role="region"
    >
      <div className={styles.diffSummaryBar}>
        <span className={styles.diffSummaryLabel}>Original da IA vs. revisão</span>
        <div className={styles.diffStats}>
          {hasChanges ? (
            <>
              <span className={styles.statAdded}>+{diff.added} linha(s)</span>
              <span className={styles.statRemoved}>-{diff.removed} linha(s)</span>
            </>
          ) : (
            <span className={styles.statNeutral}>
              Nenhuma alteração manual ainda
            </span>
          )}
        </div>
      </div>

      {diff.lines.length === 0 ? (
        <div className={styles.emptyState}>Rascunho vazio.</div>
      ) : (
        <div className={styles.diffLines}>
          {diff.lines.map((line, index) => {
            const lineClass =
              line.type === "added"
                ? styles.lineAdded
                : line.type === "removed"
                  ? styles.lineRemoved
                  : styles.lineUnchanged;
            const sign =
              line.type === "added" ? "+" : line.type === "removed" ? "-" : " ";

            return (
              <div
                className={`${styles.diffLine} ${lineClass}`}
                key={`${line.type}-${index}`}
              >
                <span aria-hidden="true" className={styles.lineSign}>
                  {sign}
                </span>
                <span className={styles.lineContent}>
                  {line.text.length > 0 ? line.text : " "}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
