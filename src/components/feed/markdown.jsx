// a small markdown reader for monologue's entries (Monologue.jsx, and the preview in /post's EntryEditor.jsx): it
// turns the text as written into React elements, never into html, so nothing typed in can run on the page. what it
// knows:
//   # a heading, ## a smaller one, ### smaller still (at the start of a line, with a space after)
//   **bold** (or __bold__), *italic* (or _italic_; an underscore inside a word stays as it is, like snake_case),
//   ***both***
//   - a list (or * or +), 1. a numbered list
//   > a quote
//   --- a line across (three or more -, * or _ on a line of their own)
//   [some text](https://…) a link; a web address on its own is a link too
//   \* a backslash in front of a sign shows the sign itself
// an empty line starts a new paragraph, and a single line break stays one, as it was typed.
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const count = (s, c) => s.split(c).length - 1;

// plain text, its line breaks kept
function plain(text, key) {
  const out = [];
  text.split("\n").forEach((line, i) => {
    if (i) out.push(<br key={key()} />);
    if (line) out.push(line);
  });
  return out;
}

// plain text with its web addresses as links, the way a moment's description has them (feed.js linked()): trailing
// punctuation stays with the sentence, and a closing bracket only joins the address if the address opened it
function withLinks(text, key) {
  const out = [];
  let at = 0;
  for (const found of text.matchAll(URL_RE)) {
    let url = found[0];
    for (;;) {
      const end = url.slice(-1);
      if (/[.,;:!?'"*_]/.test(end)) url = url.slice(0, -1);
      else if (end === ")" && count(url, "(") < count(url, ")")) url = url.slice(0, -1);
      else if (end === "]" && count(url, "[") < count(url, "]")) url = url.slice(0, -1);
      else break;
    }
    if (found.index > at) out.push(...plain(text.slice(at, found.index), key));
    out.push(
      <a key={key()} href={(/^www\./i.test(url) ? "https://" : "") + url} target="_blank" rel="noopener noreferrer">
        {url}
      </a>
    );
    at = found.index + url.length;
  }
  if (at < text.length) out.push(...plain(text.slice(at), key));
  return out;
}

// the signs inside a paragraph, whichever comes first: a backslash escape, a link, ***both***, **bold**, __bold__,
// *italic*, _italic_. (no lookbehind, which older iPhones can't read: an underscore's word edge is checked in inline())
const INLINE_RE = new RegExp(
  [
    String.raw`\\(?<escaped>[\\\x60*_{}[\]()#+\-.!>~|])`, // \x60: a backtick
    String.raw`\[(?<linkText>[^\]\n]+)\]\((?<linkHref>(?:https?:\/\/|mailto:)[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\)`,
    String.raw`\*\*\*(?=[^\s*])(?<both>[\s\S]*?[^\s*])\*\*\*`,
    String.raw`\*\*(?=\S)(?<bold>[\s\S]*?\S)\*\*`,
    String.raw`__(?=\S)(?<boldUnder>[\s\S]*?\S)__(?![\p{L}\p{N}_])`,
    String.raw`\*(?=[^\s*])(?<italic>[\s\S]*?[^\s*])\*`,
    String.raw`_(?=\S)(?<italicUnder>[\s\S]*?\S)_(?![\p{L}\p{N}_])`,
  ].join("|"),
  "gu"
);
const WORDY = /[\p{L}\p{N}_]/u;

// a paragraph's (or a heading's, or a list item's) text, its signs turned into bold, italics and links. a link's
// own text doesn't make links of the web addresses in it (links can't sit inside links)
function inline(text, key, links = true) {
  const out = [];
  const re = new RegExp(INLINE_RE.source, INLINE_RE.flags);
  const rest = (s) => (links ? withLinks(s, key) : plain(s, key));
  let at = 0;
  let m;
  while ((m = re.exec(text))) {
    const all = m[0];
    const { escaped, linkText, linkHref, both, bold, boldUnder, italic, italicUnder } = m.groups;
    // __ and _ only count at a word's edge
    if ((boldUnder != null || italicUnder != null) && WORDY.test(text[m.index - 1] || "")) {
      re.lastIndex = m.index + 1;
      continue;
    }
    if (m.index > at) out.push(...rest(text.slice(at, m.index)));
    if (escaped != null) {
      out.push(escaped);
    } else if (linkText != null) {
      const external = !linkHref.startsWith("mailto:");
      out.push(
        <a key={key()} href={linkHref} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
          {inline(linkText, key, false)}
        </a>
      );
    } else if (both != null) {
      out.push(
        <strong key={key()}>
          <em>{inline(both, key, links)}</em>
        </strong>
      );
    } else if (bold != null || boldUnder != null) {
      out.push(<strong key={key()}>{inline(bold ?? boldUnder, key, links)}</strong>);
    } else {
      out.push(<em key={key()}>{inline(italic ?? italicUnder, key, links)}</em>);
    }
    at = m.index + all.length;
  }
  if (at < text.length) out.push(...rest(text.slice(at)));
  return out;
}

const HEADING_RE = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const RULE_RE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const QUOTE_RE = /^ {0,3}> ?/;
const BULLET_RE = /^ {0,3}[-*+][ \t]+/;
const NUMBER_RE = /^ {0,3}(\d{1,9})[.)][ \t]+/;
const isHeading = (line) => {
  const m = HEADING_RE.exec(line);
  return !!(m && m[2]);
};

// a line that ends the paragraph before it: a heading, a line across, a quote, a list (a numbered one only if it
// starts at 1, so a line that happens to start "2025. " stays in its paragraph)
const interrupts = (line) =>
  isHeading(line) || RULE_RE.test(line) || QUOTE_RE.test(line) || BULLET_RE.test(line) || (NUMBER_RE.exec(line) || [])[1] === "1";

// the text's lines as blocks: headings, lines across, quotes (read as blocks again, inside), lists and paragraphs
function blocks(lines, key) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
    } else if (isHeading(line)) {
      const [, hashes, words] = HEADING_RE.exec(line);
      const Tag = "h" + Math.min(hashes.length + 1, 4); // the entry's title is the h1
      out.push(<Tag key={key()}>{inline(words, key)}</Tag>);
      i++;
    } else if (RULE_RE.test(line)) {
      out.push(<hr key={key()} />);
      i++;
    } else if (QUOTE_RE.test(line)) {
      const inner = [];
      while (i < lines.length && QUOTE_RE.test(lines[i])) inner.push(lines[i++].replace(QUOTE_RE, ""));
      out.push(<blockquote key={key()}>{blocks(inner, key)}</blockquote>);
    } else if (BULLET_RE.test(line) || NUMBER_RE.test(line)) {
      const ordered = !BULLET_RE.test(line);
      const ITEM = ordered ? NUMBER_RE : BULLET_RE;
      const start = ordered ? Number(NUMBER_RE.exec(line)[1]) : 1;
      const items = [];
      while (i < lines.length) {
        const next = lines[i];
        if (ITEM.test(next)) {
          items.push(next.replace(ITEM, ""));
          i++;
        } else if (next.trim() && !interrupts(next)) {
          items[items.length - 1] += "\n" + next.trim(); // a line carrying on the item above
          i++;
        } else if (!next.trim()) {
          // an empty line: the list goes on if another item comes after it
          let j = i;
          while (j < lines.length && !lines[j].trim()) j++;
          if (j < lines.length && ITEM.test(lines[j])) i = j;
          else break;
        } else {
          break;
        }
      }
      const List = ordered ? "ol" : "ul";
      out.push(
        <List key={key()} start={ordered && start !== 1 ? start : undefined}>
          {items.map((item) => (
            <li key={key()}>{inline(item.trim(), key)}</li>
          ))}
        </List>
      );
    } else {
      const para = [line.trim()];
      i++;
      while (i < lines.length && lines[i].trim() && !interrupts(lines[i])) para.push(lines[i++].trim());
      out.push(<p key={key()}>{inline(para.join("\n"), key)}</p>);
    }
  }
  return out;
}

export default function Markdown({ text, className }) {
  let n = 0;
  const key = () => n++;
  return <div className={className}>{blocks(String(text || "").replace(/\r\n?/g, "\n").split("\n"), key)}</div>;
}
