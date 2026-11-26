"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Copy, TerminalSquare } from "lucide-react";

/* ---------------- tiny markdown renderer ---------------- */

function slug(t: string): string {
  return t
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

function renderInline(text: string, kPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
  return parts.map((p, i) => {
    const key = `${kPrefix}-${i}`;
    if (p.startsWith("**") && p.endsWith("**")) {
      return (
        <strong key={key} className="font-semibold text-ice">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith("`") && p.endsWith("`") && p.length > 2) {
      return (
        <code
          key={key}
          className="rounded border border-edge bg-black/50 px-1.5 py-0.5 font-mono text-[11.5px] text-mint"
        >
          {p.slice(1, -1)}
        </code>
      );
    }
    if (p.startsWith("*") && p.endsWith("*") && p.length > 2) {
      return (
        <em key={key} className="text-steel">
          {p.slice(1, -1)}
        </em>
      );
    }
    return <span key={key}>{p}</span>;
  });
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* noop */
    }
  };
  return (
    <div className="group relative my-3 overflow-hidden rounded-lg border border-edge bg-black/60">
      <div className="flex items-center justify-between border-b border-edge bg-white/[0.02] px-3 py-1.5">
        <span className="micro-label !text-[8px]">
          {lang === "bash" ? "terminal" : lang || "shell"}
        </span>
        <button
          onClick={copy}
          className="flex items-center gap-1 rounded border border-edge px-1.5 py-0.5 font-mono text-[8.5px] tracking-widest text-steel transition-colors hover:border-mint/40 hover:text-mint"
        >
          {copied ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
          {copied ? "COPIED" : "COPY"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12px] leading-relaxed text-ice/90">
        {code}
      </pre>
    </div>
  );
}

function renderMarkdown(md: string): ReactNode[] {
  const lines = md.split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const flushList = (ordered: boolean, items: string[]) => {
    const Tag = ordered ? "ol" : "ul";
    out.push(
      <Tag
        key={`l-${key++}`}
        className={`my-2 space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-steel/60`}
      >
        {items.map((t, n) => (
          <li key={n} className="text-[13px] leading-relaxed text-steel">
            {renderInline(t, `li-${key}-${n}`)}
          </li>
        ))}
      </Tag>
    );
  };

  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("```")) {
      const lang = line.slice(3).trim();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith("```")) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      out.push(<CodeBlock key={`c-${key++}`} code={buf.join("\n")} lang={lang} />);
      continue;
    }
    if (line.startsWith("### ")) {
      out.push(
        <h3 key={`h-${key++}`} className="mt-6 font-mono text-[13px] font-bold tracking-[0.2em] text-mint">
          {line.slice(4)}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      out.push(
        <h2
          key={`h-${key++}`}
          id={slug(line.slice(3))}
          className="mt-8 scroll-mt-24 border-l-2 border-mint/60 pl-3 text-[18px] font-bold tracking-[0.08em] text-ice"
        >
          {line.slice(3)}
        </h2>
      );
      i++;
      continue;
    }
    if (line.startsWith("# ")) {
      out.push(
        <h1 key={`h-${key++}`} className="text-[24px] font-bold tracking-[0.06em] text-ice">
          {line.slice(2)}
        </h1>
      );
      i++;
      continue;
    }
    if (line.trim() === "---") {
      out.push(<hr key={`hr-${key++}`} className="my-7 border-edge" />);
      i++;
      continue;
    }
    if (line.startsWith("> ")) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].startsWith(">")) {
        buf.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      out.push(
        <blockquote
          key={`q-${key++}`}
          className="my-3 rounded-lg border border-amber/35 bg-amber/[0.06] px-4 py-3 text-[12.5px] leading-relaxed text-amber/90"
        >
          {renderInline(buf.join(" "), `q-${key}`)}
        </blockquote>
      );
      continue;
    }
    if (line.startsWith("- ")) {
      const items: string[] = [];
      while (i < lines.length && lines[i].startsWith("- ")) {
        items.push(lines[i].slice(2));
        i++;
      }
      flushList(false, items);
      continue;
    }
    if (/^\d+\. /.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\. /.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\. /, ""));
        i++;
      }
      flushList(true, items);
      continue;
    }
    if (line.trim() === "") {
      i++;
      continue;
    }
    const buf: string[] = [];
    while (i < lines.length && lines[i].trim() !== "" && !lines[i].startsWith("#") && !lines[i].startsWith("```") && !lines[i].startsWith("- ") && !lines[i].startsWith("> ") && !/^\d+\. /.test(lines[i]) && lines[i].trim() !== "---") {
      buf.push(lines[i]);
      i++;
    }
    if (buf.length) {
      out.push(
        <p key={`p-${key++}`} className="my-2.5 text-[13.5px] leading-relaxed text-steel">
          {renderInline(buf.join(" "), `p-${key}`)}
        </p>
      );
    } else {
      i++;
    }
  }
  return out;
}

/* ---------------- page shell ---------------- */

export function DeployGuide({ md }: { md: string }) {
  const rendered = useMemo(() => renderMarkdown(md), [md]);
  const nav = useMemo(() => {
    const items: { title: string; id: string; sub: boolean }[] = [];
    for (const l of md.split("\n")) {
      if (l.startsWith("## ")) items.push({ title: l.slice(3), id: slug(l.slice(3)), sub: false });
      else if (l.startsWith("### ")) items.push({ title: l.slice(4), id: slug(l.slice(4)), sub: true });
    }
    return items.filter((x) => x.id);
  }, [md]);

  return (
    <div className="relative min-h-screen">
      <div className="pointer-events-none fixed inset-0">
        <div className="stage-grid absolute inset-0" />
        <div className="stage-glow-mint absolute -left-40 -top-40 h-[520px] w-[520px]" />
        <div className="noise absolute inset-0" />
        <div className="scanlines absolute inset-0" />
      </div>

      <div className="relative z-10 mx-auto max-w-[1200px] px-4 py-6 md:px-8">
        {/* header */}
        <header className="panel corner-ticks mb-6 flex flex-wrap items-center gap-4 p-5">
          <TerminalSquare className="h-5 w-5 text-mint" />
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-[0.28em] text-ice">
              CROSS<span className="text-mint">HAIR</span>
            </div>
            <div className="micro-label mt-1">deployment guide · local &amp; vps</div>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <Link
              href="/"
              className="flex items-center gap-1.5 rounded-lg border border-edge bg-white/[0.03] px-3 py-2 font-mono text-[9.5px] tracking-[0.18em] text-steel transition-colors hover:border-mint/40 hover:text-mint"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> TERMINAL
            </Link>
          </div>
        </header>

        <div className="flex flex-col gap-6 lg:flex-row">
          {/* TOC */}
          <nav className="panel h-fit shrink-0 p-4 lg:sticky lg:top-6 lg:w-[250px]">
            <div className="micro-label mb-3">contents</div>
            <div className="flex flex-col gap-0.5">
              {nav.map((n) => (
                <a
                  key={n.id}
                  href={`#${n.id}`}
                  className={`rounded px-2 py-1 font-mono text-[10px] leading-snug tracking-wider transition-colors ${
                    n.sub ? "pl-4 text-steel/70 hover:text-ice" : "text-ice/85 hover:bg-mint/10 hover:text-mint"
                  }`}
                >
                  {n.title}
                </a>
              ))}
            </div>
          </nav>

          {/* content */}
          <article className="panel corner-ticks min-w-0 flex-1 p-6 md:p-8">
            {rendered}
          </article>
        </div>

        <footer className="mt-6 pb-4 text-center">
          <span className="micro-label !text-[8.5px]">
            crosshair desk · live orders follow the server region · deploy where permitted
          </span>
        </footer>
      </div>
    </div>
  );
}
