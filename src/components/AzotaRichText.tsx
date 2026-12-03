"use client";

import React from "react";

export interface AssetItem {
  type: "image" | "mathml" | "mathtype";
  url?: string;
  text?: string;
  filename?: string;
}

interface AzotaRichTextProps {
  text: string;
  assets?: Record<string, AssetItem>;
  className?: string;
}

const TOKEN_REGEX =
  /(\[img:\$([^$\]]+)\$\]|\[!m:\$([^$\]]+)\$\]|\[((?:![a-z]+)+):\$([\s\S]*?)\$\])/g;

export default function AzotaRichText({ text, assets = {}, className = "" }: AzotaRichTextProps) {
  if (!text) return null;

  const lines = text.split("\n");

  return (
    <span className={`break-words ${className}`}>
      {lines.map((line, lineIdx) => {
        const parts: React.ReactNode[] = [];
        let lastIndex = 0;
        let match: RegExpExecArray | null;
        TOKEN_REGEX.lastIndex = 0;

        while ((match = TOKEN_REGEX.exec(line)) !== null) {
          if (match.index > lastIndex) {
            parts.push(line.slice(lastIndex, match.index));
          }

          const key = `${lineIdx}-${match.index}`;

          if (match[2]) {
            // [img:$img_4$]
            const imgKey = match[2];
            const asset = assets[imgKey];
            if (asset?.url) {
              parts.push(
                <span key={key} className="block my-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset.url}
                    alt={imgKey}
                    className="max-h-56 max-w-full rounded-lg border border-slate-200 bg-white p-1 inline-block"
                  />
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
                  className="inline-block max-h-14 max-w-full h-auto align-middle mx-0.5 my-0.5"
                />
              );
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
          <React.Fragment key={lineIdx}>
            {parts}
            {lineIdx < lines.length - 1 && <br />}
          </React.Fragment>
        );
      })}
    </span>
  );
}
