// Run on private UTF-8 originals before encrypting the release.
function check(ok, detail) {
  if (!ok) throw new Error(`Unexpected source format: ${detail}`);
}

function scripted(id, name, count, text) {
  const sections = text.split('\n\n---\n\n');
  check(sections.length === 3, `${id} sections`);
  const [intro, body, outro] = sections;
  const blocks = body.split(/\n\n(?=## Reel \d+: )/);
  check(blocks.length === count, `${id} reel count`);
  const reels = blocks.map((block, i) => {
    const number = i + 1;
    const match = /^## Reel (\d+): (.+)\n\n([\s\S]+?)\n\nProduction note: (.+)$/.exec(block);
    check(match && Number(match[1]) === number, `${id} reel ${number}`);
    const [, , title, script, note] = match;
    return { id: `${id}-${number}`, number, title, script, note };
  });
  return { id, name, intro, reels, outro };
}

function ideas(text) {
  const sections = text.split(/\n\n(?=## )/);
  check(sections.length === 4, 'Part 3 sections');
  const [intro, sampleSection, ideaSection, outro] = sections;
  const [samples, ...examples] = sampleSection.split(/\n\n(?=### Sample )/);
  const [grid, rows] = ideaSection.split(/\n\n(?=1\. )/);
  check(examples.length === 2 && rows, 'Part 3 examples and grid');
  const scripts = new Map();
  for (const example of examples) {
    const match = /^### Sample (E\d+): "(.+)"\n\n([\s\S]+)$/.exec(example);
    check(match, 'sample');
    const [, ref, title, script] = match;
    scripts.set(ref, { title, script });
  }
  const reels = rows.split('\n').map((line, i) => {
    const number = i + 1;
    const id = `eagle-${number}`;
    const prefix = `${number}. `;
    check(line.startsWith(prefix), id);
    const row = line.slice(prefix.length);
    const ref = /^Use Sample (E\d+) /.exec(row)?.[1];
    if (ref) {
      check(scripts.has(ref), `${id} reference`);
      return { id, number, ...scripts.get(ref), note: row };
    }
    // The source supplies briefs, not spoken dialogue, for the other ideas.
    const match = /^"(.+?)" \/ (Hook: .+ \/ Beats: .+ \/ Cutaway: .+) \/ (Voice: .+)$/.exec(row);
    check(match, id);
    const [, title, script, note] = match;
    return { id, number, title, script, note };
  });
  check(reels.length === 18, 'Part 3 idea count');
  return { id: 'eagle', name: 'Eagle Vision', intro, headings: { samples, grid }, reels, outro };
}

// Self-contained so copying a book in the browser can use the current edits.
export function bookText(book) {
  const { id, intro, reels, outro, headings } = book;
  if (id !== 'eagle') {
    const body = reels.map(({ number, title, script, note }) =>
      `## Reel ${number}: ${title}\n\n${script}\n\nProduction note: ${note}`
    ).join('\n\n');
    return [intro, body, outro].join('\n\n---\n\n');
  }
  const examples = [];
  const rows = reels.map(({ number, title, script, note }) => {
    const ref = /^Use Sample (E\d+) /.exec(note)?.[1];
    if (ref) {
      examples.push(`### Sample ${ref}: "${title}"\n\n${script}`);
      return `${number}. ${note}`;
    }
    return `${number}. "${title}" / ${script} / ${note}`;
  });
  return [intro, headings.samples, ...examples, headings.grid, rows.join('\n'), outro].join('\n\n');
}

export function parse({ boss, renew, eagle, members }) {
  const start = eagle.search(/^# PART 3: /m);
  check(start >= 0, 'Part 3');
  const part3 = eagle.slice(start);
  const books = [
    scripted('boss', 'The BOSS', 58, boss),
    scripted('renew', 'Renew U', 56, renew),
    ideas(part3),
  ];
  const sources = [boss, renew, part3];
  books.forEach((book, i) => check(bookText(book) === sources[i], `${book.id} round trip`));
  check(typeof members === 'string' && members.length, 'membership list');
  return { books, members };
}
