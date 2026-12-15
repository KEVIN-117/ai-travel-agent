/* Motor de Markdown para las respuestas del agente (sin librerías).
   La salida del modelo no es confiable, así que el orden importa:
   1) se apartan el código y los enlaces, 2) se escapa TODO el texto, 3) recién ahí se aplica el formato.
   Así nunca puede colarse HTML, y solo se aceptan enlaces http(s) y mailto.

   Soporta: párrafos, títulos, listas (un nivel), bloques de código, citas, separadores,
   tablas, **negrita**, *cursiva*, ~~tachado~~, `código` y [enlaces](https://…). */

/** @param {string} s */
const escapeHtml = s => s.replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c));

/* ---------- En línea ---------- */

const SAFE_URL = /^(https?:|mailto:)/i;
const HOLE = '\u0000'; // marca de un fragmento ya renderizado que el formato no debe tocar

/** @param {string} s */
const emphasis = s => s
  .replace(/\*\*\*(?!\s)(.+?)(?<!\s)\*\*\*/g, '<strong><em>$1</em></strong>')
  .replace(/\*\*(?!\s)(.+?)(?<!\s)\*\*/g, '<strong>$1</strong>')
  .replace(/(?<!\w)__(?!\s)(.+?)(?<!\s)__(?!\w)/g, '<strong>$1</strong>')
  .replace(/~~(?!\s)(.+?)(?<!\s)~~/g, '<del>$1</del>')
  .replace(/(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, '<em>$1</em>')
  .replace(/(?<!\w)_(?!\s)(.+?)(?<!\s)_(?!\w)/g, '<em>$1</em>');

/** @param {string} text */
export const renderInline = text => {
  /** @type {string[]} */
  const holes = [];
  /** @param {string} html */
  const keep = html => `${HOLE}${holes.push(html) - 1}${HOLE}`;

  let s = text.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${escapeHtml(code)}</code>`));
  s = escapeHtml(s);
  // La URL ya está escapada (& → &amp;, " → &quot;): es segura dentro del atributo.
  // Acepta un nivel de paréntesis balanceados, como en …/wiki/Uyuni_(town).
  s = s.replace(/\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g, (_, label, url) =>
    keep(SAFE_URL.test(url)
      ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${emphasis(label)}</a>`
      : emphasis(label)));
  s = emphasis(s);

  const restore = /** @param {string} str @returns {string} */ str =>
    str.replace(new RegExp(`${HOLE}(\\d+)${HOLE}`, 'g'), (_, i) => restore(holes[+i]));
  return restore(s);
};

/* ---------- Bloques ---------- */

const FENCE = /^\s*```\s*(.*)$/;
const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?(.*)$/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const NUMBERED = /^\s*(\d+)[.)]\s+(.*)$/;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** @param {string} line */
const cells = line => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => renderInline(c.trim()));

/** Toma líneas seguidas mientras cumplan el patrón. @param {string[]} lines @param {number} i @param {RegExp} re */
const takeWhile = (lines, i, re) => {
  const taken = [];
  while (i < lines.length && re.test(lines[i])) taken.push(lines[i++]);
  return { taken, next: i };
};

/**
 * Cada regla reconoce un tipo de bloque en la línea i y lo convierte.
 * @typedef {{ test: (lines: string[], i: number) => boolean,
 *             parse: (lines: string[], i: number) => { html: string, next: number } }} BlockRule
 */

/** @type {BlockRule[]} */
const RULES = [
  { // bloque de código: el contenido va tal cual, escapado; un bloque sin cerrar llega hasta el final
    test: (lines, i) => FENCE.test(lines[i]),
    parse: (lines, i) => {
      const lang = lines[i].match(FENCE)?.[1].trim() ?? '';
      const end = lines.findIndex((l, j) => j > i && /^\s*```\s*$/.test(l));
      const stop = end === -1 ? lines.length : end;
      const cls = /^[\w+-]+$/.test(lang) ? ` class="language-${lang}"` : '';
      return { html: `<pre><code${cls}>${escapeHtml(lines.slice(i + 1, stop).join('\n'))}</code></pre>`, next: stop + 1 };
    },
  },
  { // títulos: dentro de una burbuja, # es h3 y nada pasa de h5
    test: (lines, i) => HEADING.test(lines[i]),
    parse: (lines, i) => {
      const [, hashes, text] = /** @type {RegExpMatchArray} */ (lines[i].match(HEADING));
      const level = Math.min(hashes.length + 2, 5);
      return { html: `<h${level}>${renderInline(text)}</h${level}>`, next: i + 1 };
    },
  },
  {
    test: (lines, i) => RULE.test(lines[i]),
    parse: (_, i) => ({ html: '<hr>', next: i + 1 }),
  },
  { // tabla: una fila de encabezado seguida de |---|---|
    test: (lines, i) => lines[i].includes('|') && TABLE_SEPARATOR.test(lines[i + 1] ?? '') && lines[i + 1].includes('-'),
    parse: (lines, i) => {
      const head = cells(lines[i]).map(c => `<th>${c}</th>`).join('');
      const { taken, next } = takeWhile(lines, i + 2, /\|/);
      const body = taken.map(row => `<tr>${cells(row).map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
      return { html: `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`, next };
    },
  },
  {
    test: (lines, i) => QUOTE.test(lines[i]),
    parse: (lines, i) => {
      const { taken, next } = takeWhile(lines, i, QUOTE);
      const text = taken.map(l => renderInline(l.match(QUOTE)?.[1] ?? '')).join('<br>');
      return { html: `<blockquote>${text}</blockquote>`, next };
    },
  },
  {
    test: (lines, i) => BULLET.test(lines[i]),
    parse: (lines, i) => {
      const { taken, next } = takeWhile(lines, i, BULLET);
      return { html: `<ul>${taken.map(l => `<li>${renderInline(l.match(BULLET)?.[1] ?? '')}</li>`).join('')}</ul>`, next };
    },
  },
  {
    test: (lines, i) => NUMBERED.test(lines[i]),
    parse: (lines, i) => {
      const { taken, next } = takeWhile(lines, i, NUMBERED);
      const first = Number(taken[0].match(NUMBERED)?.[1]);
      const start = first !== 1 ? ` start="${first}"` : '';
      return { html: `<ol${start}>${taken.map(l => `<li>${renderInline(l.match(NUMBERED)?.[2] ?? '')}</li>`).join('')}</ol>`, next };
    },
  },
];

/** @param {string[]} lines @param {number} i */
const startsBlock = (lines, i) => RULES.some(rule => rule.test(lines, i));

// Regla por defecto: líneas seguidas hasta una en blanco o hasta que empiece otro bloque.
/** @param {string[]} lines @param {number} i */
const paragraph = (lines, i) => {
  const taken = [];
  do taken.push(lines[i++]);
  while (i < lines.length && lines[i].trim() && !startsBlock(lines, i));
  return { html: `<p>${taken.map(l => renderInline(l.trim())).join('<br>')}</p>`, next: i };
};

/** @param {string} source */
export const renderMarkdown = source => {
  const lines = source.replace(/\r\n?/g, '\n').replaceAll(HOLE, '').split('\n');
  const html = [];
  let i = 0;
  while (i < lines.length) {
    if (!lines[i].trim()) { i++; continue; }
    const rule = RULES.find(r => r.test(lines, i));
    const block = rule ? rule.parse(lines, i) : paragraph(lines, i);
    html.push(block.html);
    i = block.next;
  }
  return html.join('');
};
