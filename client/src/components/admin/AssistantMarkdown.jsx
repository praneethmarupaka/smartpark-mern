import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const markdownComponents = {
  h1: ({ children }) => <h3 className="mt-3 text-base font-extrabold text-slate-900 first:mt-0">{children}</h3>,
  h2: ({ children }) => <h4 className="mt-3 text-sm font-extrabold text-slate-900 first:mt-0">{children}</h4>,
  h3: ({ children }) => <h5 className="mt-3 text-sm font-bold text-slate-900 first:mt-0">{children}</h5>,
  p: ({ children }) => <p className="mt-2 first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children }) => <ol className="mt-2 list-decimal space-y-1 pl-5">{children}</ol>,
  li: ({ children }) => <li>{children}</li>,
  strong: ({ children }) => <strong className="font-bold">{children}</strong>,
  code: ({ inline, children }) => inline
    ? <code className="rounded bg-slate-200 px-1 py-0.5 text-[0.9em]">{children}</code>
    : <code>{children}</code>,
  pre: ({ children }) => <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{children}</pre>,
  table: ({ children }) => <div className="mt-3 overflow-x-auto"><table className="min-w-full border-collapse text-left text-xs">{children}</table></div>,
  th: ({ children }) => <th className="border border-slate-300 bg-slate-200 px-2 py-1 font-bold">{children}</th>,
  td: ({ children }) => <td className="border border-slate-300 px-2 py-1 align-top">{children}</td>,
  blockquote: ({ children }) => <blockquote className="mt-2 border-l-4 border-amber-400 pl-3 text-slate-600">{children}</blockquote>,
  a: ({ children }) => <span>{children}</span>,
  img: ({ alt }) => <span>{alt || '[image omitted]'}</span>,
  input: () => <span aria-hidden="true">[ ]</span>
};

export const AssistantMarkdown = ({ content }) => (
  <div className="assistant-markdown">
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
      {content || ''}
    </ReactMarkdown>
  </div>
);
