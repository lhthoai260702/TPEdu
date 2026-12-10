"use client";

import React, { memo, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { X, ZoomIn } from "lucide-react";

export interface AssetItem {
  type: "image" | "mathml" | "mathtype";
  url?: string;
  text?: string;
  mathml?: string;
  filename?: string;
}

const ALLOWED_MATHML_TAGS = new Set([
  "math",
  "mrow",
  "mi",
  "mn",
  "mo",
  "mtext",
  "mspace",
  "mfrac",
  "msup",
  "msub",
  "msubsup",
  "msqrt",
  "mroot",
  "mover",
  "munder",
  "munderover",
  "mtable",
  "mtr",
  "mtd",
  "mmultiscripts",
  "mprescripts",
]);

const ALLOWED_MATHML_ATTRS = new Set([
  "mathvariant",
  "accent",
  "accentunder",
  "stretchy",
  "linethickness",
  "display",
  "width",
]);

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

interface MathNode {
  tag: string;
  attrs: Record<string, string>;
  children: Array<MathNode | string>;
}

function parseSafeMathML(xml: string): MathNode | null {
  const tokenRe = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g;
  const root: MathNode = { tag: "__root__", attrs: {}, children: [] };
  const stack: MathNode[] = [root];
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(xml)) !== null) {
    if (m[5] !== undefined) {
      const txt = decodeXmlEntities(m[5]);
      if (txt) stack[stack.length - 1].children.push(txt);
      continue;
    }

    const isClose = m[1] === "/";
    const tag = m[2].toLowerCase();
    const rawAttrs = m[3] || "";
    const isSelfClose = m[4] === "/";

    if (!ALLOWED_MATHML_TAGS.has(tag)) continue;

    if (isClose) {
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    const attrs: Record<string, string> = {};
    const attrRe = /([a-zA-Z]+)="([^"]*)"/g;
    let am: RegExpExecArray | null;
    while ((am = attrRe.exec(rawAttrs)) !== null) {
      if (ALLOWED_MATHML_ATTRS.has(am[1])) {
        attrs[am[1]] = decodeXmlEntities(am[2]);
      }
    }

    const node: MathNode = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!isSelfClose) {
      stack.push(node);
    }
  }

  const firstMath = root.children.find(
    (c): c is MathNode => typeof c !== "string" && c.tag === "math"
  );
  return firstMath || null;
}

function renderMathNode(node: MathNode | string, key: string): React.ReactNode {
  if (typeof node === "string") return node;
  const props: Record<string, unknown> = { key, ...node.attrs };
  if (node.tag === "math") {
    props.className = "tpedu-math";
  }
  const kids = node.children.map((c, idx) => renderMathNode(c, `${key}-${idx}`));
  return React.createElement(node.tag, props, kids.length > 0 ? kids : undefined);
}

interface AzotaRichTextProps {
  text: string;
  assets?: Record<string, AssetItem>;
  className?: string;
}

const TOKEN_REGEX =
  /(\[img:\$([^$\]]+)\$\]|\[!m:\$([^$\]]+)\$\]|\[((?:![a-z]+)+):\$([\s\S]*?)\$\])/g;

const EMPTY_ASSETS: Record<string, AssetItem> = {};

const AzotaRichText = memo(function AzotaRichText({
  text,
  assets = EMPTY_ASSETS,
  className = "",
}: AzotaRichTextProps) {
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  const renderedContent = useMemo(() => {
    if (!text) return null;

    const renderRichLines = (raw: string, keyPrefix: string) => {
      const lines = raw.split("\n");
      return lines.map((line, lineIdx) => {
        const parts: React.ReactNode[] = [];
        let lastIndex = 0;
        let match: RegExpExecArray | null;
        TOKEN_REGEX.lastIndex = 0;

        while ((match = TOKEN_REGEX.exec(line)) !== null) {
          if (match.index > lastIndex) {
            parts.push(line.slice(lastIndex, match.index));
          }

          const key = `${keyPrefix}-${lineIdx}-${match.index}`;

          if (match[2]) {
            // [img:$img_4$]
            const imgKey = match[2];
            const asset = assets[imgKey];
            if (asset?.url) {
              const imgUrl = asset.url;
              parts.push(
                <span key={key} className="block my-2">
                  <span
                    role="button"
                    tabIndex={0}
                    title="Chạm để phóng to hình ảnh"
                    onClick={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setZoomUrl(imgUrl);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.stopPropagation();
                        e.preventDefault();
                        setZoomUrl(imgUrl);
                      }
                    }}
                    className="relative inline-block max-w-full group cursor-zoom-in"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={imgUrl}
                      alt={imgKey}
                      loading="lazy"
                      decoding="async"
                      className="max-h-56 max-w-full rounded-lg border border-slate-200 bg-white p-1 block"
                    />
                    <span className="absolute bottom-2 right-2 w-7 h-7 rounded-lg bg-slate-900/70 text-white flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition">
                      <ZoomIn className="w-4 h-4" />
                    </span>
                  </span>
                </span>
              );
            } else {
              parts.push(
                <span
                  key={key}
                  className="inline-flex items-center px-2 py-0.5 mx-0.5 rounded bg-slate-100 border border-slate-200 text-xs text-slate-600 font-mono"
                >
                  🖼 {imgKey}
                </span>
              );
            }
          } else if (match[3]) {
            // [!m:$mathml_2$] or [!m:$mathtype_5$]
            const mKey = match[3];
            const asset = assets[mKey];
            const isWebImage =
              asset?.url &&
              (asset.url.startsWith("data:image/") ||
                /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(asset.url));
            const isWmf = asset?.url && /\.wmf$/i.test(asset.url);
            const imgSrc = isWebImage
              ? asset.url
              : isWmf && asset?.url
              ? `/api/wmf-to-svg?path=${encodeURIComponent(asset.url)}&v=3`
              : null;

            if (imgSrc) {
              parts.push(
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={key}
                  src={imgSrc}
                  alt={mKey}
                  loading="lazy"
                  decoding="async"
                  className="inline-block max-h-14 max-w-full h-auto align-middle mx-0.5 my-0.5"
                />
              );
            } else if (asset?.mathml && asset.type === "mathml") {
              const mathTree = parseSafeMathML(asset.mathml);
              if (mathTree) {
                parts.push(
                  <span key={key} className="inline-block align-baseline mx-0.5">
                    {renderMathNode(mathTree, `${key}-m`)}
                  </span>
                );
              } else {
                parts.push(
                  <span key={key} className="font-serif italic text-slate-900 mx-0.5">
                    {asset.text || "∑"}
                  </span>
                );
              }
            } else if (asset?.text && asset.type === "mathml") {
              parts.push(
                <span
                  key={key}
                  className="font-serif italic text-slate-900 px-1 py-0.5 rounded bg-blue-50/70"
                >
                  {asset.text}
                </span>
              );
            } else {
              parts.push(
                <span
                  key={key}
                  title={asset?.filename || mKey}
                  className="inline-flex items-center px-1.5 py-0.5 mx-0.5 rounded bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-700 font-mono align-middle"
                >
                  ∑ {mKey}
                </span>
              );
            }
          } else if (match[4] && match[5] !== undefined) {
            // Formatting flags: [!b:$...$], [!sub!hl:$...$], etc.
            const flags = match[4].split("!").filter(Boolean);
            const content = match[5];

            let node: React.ReactNode = content;
            if (flags.includes("sub")) node = <sub>{node}</sub>;
            if (flags.includes("sup")) node = <sup>{node}</sup>;
            if (flags.includes("b")) node = <strong className="font-bold">{node}</strong>;
            if (flags.includes("i")) node = <em className="italic">{node}</em>;
            if (flags.includes("u")) node = <u className="underline">{node}</u>;
            if (flags.includes("hl")) {
              node = <mark className="bg-amber-200/80 text-slate-900 px-0.5 rounded">{node}</mark>;
            }
            if (flags.includes("cl")) {
              node = <span className="text-blue-700">{node}</span>;
            }
            parts.push(<React.Fragment key={key}>{node}</React.Fragment>);
          }

          lastIndex = match.index + match[0].length;
        }

        if (lastIndex < line.length) {
          parts.push(line.slice(lastIndex));
        }

        return (
          <React.Fragment key={`${keyPrefix}-${lineIdx}`}>
            {parts}
            {lineIdx < lines.length - 1 && <br />}
          </React.Fragment>
        );
      });
    };

    const renderRichBlocks = (raw: string, keyPrefix: string): React.ReactNode => {
      if (!raw.includes("[[TBL]]")) {
        return renderRichLines(raw, keyPrefix);
      }
      const nodes: React.ReactNode[] = [];
      const tblRe = /\[\[TBL\]\]\n?([\s\S]*?)\n?\[\[\/TBL\]\]/g;
      let lastIdx = 0;
      let m: RegExpExecArray | null;
      let tblIdx = 0;

      while ((m = tblRe.exec(raw)) !== null) {
        const before = raw.slice(lastIdx, m.index).replace(/^\n+|\n+$/g, "");
        if (before) {
          nodes.push(
            <span key={`${keyPrefix}-pre-${tblIdx}`} className="block">
              {renderRichLines(before, `${keyPrefix}-pre-${tblIdx}`)}
            </span>
          );
        }

        const rows = m[1]
          .split("\n")
          .map((r) => r.trim())
          .filter(Boolean)
          .map((r) => r.split(" || ").map((c) => c.trim()));

        if (rows.length > 0) {
          const [headerRow, ...bodyRows] = rows;
          const isWide = headerRow.length >= 6;
          nodes.push(
            <span
              key={`${keyPrefix}-tbl-${tblIdx}`}
              className="block my-2.5 overflow-x-auto rounded-xl border border-slate-200 bg-white"
            >
              <table
                className={`w-full border-collapse text-slate-800 ${
                  isWide ? "text-xs" : "text-[13px] sm:text-sm"
                }`}
              >
                <thead>
                  <tr className="bg-slate-100/90 border-b border-slate-200">
                    {headerRow.map((cell, cIdx) => (
                      <th
                        key={cIdx}
                        className={`px-2.5 py-2 font-bold text-slate-800 border-r last:border-r-0 border-slate-200 ${
                          cIdx === 0 ? "text-left" : "text-center"
                        }`}
                      >
                        {cell ? renderRichLines(cell, `${keyPrefix}-t${tblIdx}-h-${cIdx}`) : ""}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bodyRows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="border-b last:border-b-0 border-slate-200/80 odd:bg-white even:bg-slate-50/50"
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`px-2.5 py-1.5 font-normal border-r last:border-r-0 border-slate-200/80 align-top ${
                            cIdx === 0 ? "text-left font-medium text-slate-800" : "text-center"
                          }`}
                        >
                          {cell
                            ? renderRichLines(cell, `${keyPrefix}-t${tblIdx}-r${rIdx}-c${cIdx}`)
                            : ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </span>
          );
        }

        lastIdx = m.index + m[0].length;
        tblIdx += 1;
      }

      const after = raw.slice(lastIdx).replace(/^\n+|\n+$/g, "");
      if (after) {
        nodes.push(
          <span key={`${keyPrefix}-post`} className="block">
            {renderRichLines(after, `${keyPrefix}-post`)}
          </span>
        );
      }

      return <>{nodes}</>;
    };

    // Fallback rendering if a question's raw content still contains [[CTX]]...[[/CTX]]
    const ctxMatch = text.match(/^\[\[CTX\]\]\n?([\s\S]*?)\n?\[\[\/CTX\]\]\n?([\s\S]*)$/);
    if (ctxMatch) {
      const ctxBody = ctxMatch[1].trim();
      const stemBody = ctxMatch[2].trim();
      return (
        <>
          {ctxBody && (
            <span className="block mb-2.5 p-3 rounded-xl bg-sky-50/80 border border-sky-200/80 text-[13px] sm:text-sm font-normal text-slate-700 leading-relaxed">
              <span className="block text-[11px] font-bold uppercase tracking-wide text-sky-700 mb-1">
                Dữ kiện chung
              </span>
              {renderRichBlocks(ctxBody, "ctx")}
            </span>
          )}
          {stemBody && renderRichBlocks(stemBody, "stem")}
        </>
      );
    }

    return renderRichBlocks(text, "main");
  }, [text, assets]);

  if (!text) return null;

  return (
    <span className={`break-words ${className}`}>
      {renderedContent}
      {zoomUrl &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
            onClick={() => setZoomUrl(null)}
          >
            <button
              type="button"
              onClick={() => setZoomUrl(null)}
              aria-label="Đóng ảnh phóng to"
              className="fixed top-4 right-4 z-[101] w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center backdrop-blur transition cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <div
              className="max-w-[95vw] max-h-[88vh] overflow-auto rounded-2xl bg-white p-2 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomUrl}
                alt="Ảnh phóng to"
                className="max-w-full max-h-[84vh] w-auto h-auto object-contain rounded-xl"
              />
            </div>
          </div>,
          document.body
        )}
    </span>
  );
});

export default AzotaRichText;
