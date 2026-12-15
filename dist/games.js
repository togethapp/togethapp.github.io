// Généré par tools/bundle.js — modifiez les sources, pas ce fichier.
(globalThis.TOGETHER_PARTS ||= {}).games = ({ EXPORT_MODE, PRESETS, PRESET_GROUPS, actionsHtml, addRound, archiveGame, ask, attachedHtml, backButtonHtml, cardCount, chainButtonsHtml, completingScore, createGame, dealerFor, destinationForNew, download, emptyHelperEntry, escapeHtml, eventLinkHtml, flash, flashHtml, forget, formatDate, gameStatus, gameTitle, getPreset, helperTotal, inGroupHtml, isEmptyEntry, landing, makeDialog, myName, myNameIn, navigate, parseIntOrNull, parseScore, persist, presetConfig, presetLabel, recentNames, removeRound, renamePlayer, render, replaceGame, replayGame, resetGroupChoice, rosterForNew, rosterName, roundScore, setFinished, shareBarHtml, shareLink, showCopyDialog, standings, startSharing, state, t, tapCard, toggleSwitch, totals, undoCard, updateRound, validateRound, view, willBeInHtml, withMeFirst, withoutMe }) => {
// ---- src/tarot.js ----------------------------------------------------
const THRESHOLDS = { 0: 56, 1: 51, 2: 41, 3: 36 };
const TOTAL_POINTS = 91;
const CONTRACTS = [
{ id: 'petite', multiplier: 1 },
{ id: 'garde', multiplier: 2 },
{ id: 'gardeSans', multiplier: 4 },
{ id: 'gardeContre', multiplier: 6 },
];
const POIGNEES = [
{ id: 'none', value: 0 },
{ id: 'simple', value: 20 },
{ id: 'double', value: 30 },
{ id: 'triple', value: 40 },
];
const CHELEMS = [
{ id: 'none', value: 0 },
{ id: 'announcedMade', value: 400 },
{ id: 'announcedFailed', value: -200 },
{ id: 'unannouncedMade', value: 200 },
];
function contractMultiplier(id) {
return CONTRACTS.find((contract) => contract.id === id)?.multiplier ?? 1;
}
function valueOf(list, id) {
return list.find((item) => item.id === id)?.value ?? 0;
}
function scoreDeal(players, deal) {
const threshold = THRESHOLDS[deal.oudlers] ?? THRESHOLDS[0];
const gap = deal.points - threshold;
const won = gap >= 0;
const multiplier = contractMultiplier(deal.contract);
const petit = deal.petitAuBout === 'taker' ? 10 : deal.petitAuBout === 'defence' ? -10 : 0;
const inner = 25 + Math.abs(gap) + (won ? petit : -petit);
const poignee = valueOf(POIGNEES, deal.poignee);
const chelem = valueOf(CHELEMS, deal.chelem);
const amount = (won ? 1 : -1) * inner * multiplier + (won ? poignee : -poignee) + chelem;
const scores = {};
const partnered = deal.partnerId && deal.partnerId !== deal.takerId;
for (const player of players) {
if (player.id === deal.takerId) {
scores[player.id] = partnered ? 2 * amount : (players.length - 1) * amount;
} else if (partnered && player.id === deal.partnerId) {
scores[player.id] = amount;
} else {
scores[player.id] = -amount;
}
}
return {
threshold,
gap,
won,
multiplier,
amount,
scores,
breakdown: {
threshold,
points: deal.points,
gap,
base: 25,
petit,
inner,
multiplier,
poignee: won ? poignee : -poignee,
chelem,
amount,
},
};
}
function isCompleteDeal(players, deal) {
if (!deal?.takerId || !players.some((player) => player.id === deal.takerId)) return false;
if (!CONTRACTS.some((contract) => contract.id === deal.contract)) return false;
if (![0, 1, 2, 3].includes(deal.oudlers)) return false;
return Number.isFinite(deal.points) && deal.points >= 0 && deal.points <= TOTAL_POINTS;
}

// ---- src/recap.js ----------------------------------------------------
function recapText(game, t, { title, withRounds = false } = {}) {
const status = gameStatus(game);
const rows = status.standings;
const lines = [];
lines.push(`${title} — ${t('home.rounds', { count: game.rounds.length })}`);
if (status.finished && status.winners.length) {
lines.push(
t(status.winners.length > 1 ? 'home.winners' : 'home.winner', {
name: status.winners.map((row) => row.name).join(', '),
}),
);
}
lines.push('');
rows.forEach((row) => {
lines.push(`${row.rank}. ${row.name} — ${row.total}`);
});
if (withRounds && game.rounds.length) {
lines.push('');
lines.push(t('game.perRound'));
game.rounds.forEach((round, index) => {
const scores = game.players.map((player) => `${player.name} ${roundScore(round, player.id)}`);
lines.push(`${index + 1}. ${scores.join(' · ')}`);
});
}
return lines.join('\n');
}

// ---- src/export-docx.js ----------------------------------------------
const CRC_TABLE = (() => {
const table = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
let c = n;
for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
table[n] = c >>> 0;
}
return table;
})();
function crc32(bytes) {
let c = 0xffffffff;
for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
return (c ^ 0xffffffff) >>> 0;
}
const encoder = new TextEncoder();
function zip(entries) {
const files = entries.map(({ name, text }) => ({
name: encoder.encode(name),
data: encoder.encode(text),
}));
const chunks = [];
const central = [];
let offset = 0;
const u16 = (n) => [n & 0xff, (n >>> 8) & 0xff];
const u32 = (n) => [n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff];
for (const file of files) {
const sum = crc32(file.data);
const header = [
...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0),
...u16(0), ...u16(0x21), 
...u32(sum), ...u32(file.data.length), ...u32(file.data.length),
...u16(file.name.length), ...u16(0),
];
chunks.push(Uint8Array.from(header), file.name, file.data);
central.push([
...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0),
...u16(0), ...u16(0x21),
...u32(sum), ...u32(file.data.length), ...u32(file.data.length),
...u16(file.name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
...u32(0), ...u32(offset),
]);
offset += header.length + file.name.length + file.data.length;
}
const directory = [];
let directorySize = 0;
central.forEach((entry, index) => {
directory.push(Uint8Array.from(entry), files[index].name);
directorySize += entry.length + files[index].name.length;
});
const end = [
...u32(0x06054b50), ...u16(0), ...u16(0),
...u16(files.length), ...u16(files.length),
...u32(directorySize), ...u32(offset), ...u16(0),
];
const parts = [...chunks, ...directory, Uint8Array.from(end)];
const total = parts.reduce((sum, part) => sum + part.length, 0);
const out = new Uint8Array(total);
let at = 0;
for (const part of parts) {
out.set(part, at);
at += part.length;
}
return out;
}
function escapeXml(value) {
return String(value ?? '').replace(/[&<>"']/g, (char) =>
({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]),
);
}
const paragraph = (text, { bold = false, size = 22, spacing = 120 } = {}) =>
`<w:p><w:pPr><w:spacing w:after="${spacing}"/></w:pPr><w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`;
const cell = (text, bold) =>
`<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${paragraph(text, { bold, spacing: 0 })}</w:tc>`;
const row = (cells, bold) => `<w:tr>${cells.map((value) => cell(value, bold)).join('')}</w:tr>`;
const USABLE_WIDTH = 9638;
const table = (header, rows) => {
const width = Math.floor(USABLE_WIDTH / Math.max(header.length, 1));
const grid = `<w:tblGrid>${header.map(() => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>`;
return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="${USABLE_WIDTH}" w:type="dxa"/>` +
`<w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
.map((side) => `<w:${side} w:val="single" w:sz="4" w:color="BFBFBF"/>`)
.join('')}</w:tblBorders></w:tblPr>${grid}` +
row(header, true) +
rows.map((cells) => row(cells, false)).join('') +
`</w:tbl>`;
};
function buildDocx(report) {
const body = [
paragraph(report.title, { bold: true, size: 36 }),
report.subtitle ? paragraph(report.subtitle, { size: 20 }) : '',
report.winner ? paragraph(report.winner, { bold: true, size: 24 }) : '',
paragraph(report.standingsTitle, { bold: true, size: 26 }),
table(report.standingsHeader, report.standings),
paragraph('', { spacing: 200 }),
report.rounds.length ? paragraph(report.roundsTitle, { bold: true, size: 26 }) : '',
report.rounds.length ? table(report.roundsHeader, report.rounds) : '',
paragraph('', { spacing: 0 }),
].join('');
return zip([
{
name: '[Content_Types].xml',
text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
},
{
name: '_rels/.rels',
text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
},
{
name: 'word/document.xml',
text: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`,
},
]);
}

// ---- src/export-pdf.js -----------------------------------------------
const PAGE = { width: 595, height: 842, margin: 56 }; 
function latin1Bytes(text) {
const out = new Uint8Array(text.length);
for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xff;
return out;
}
function pdfString(value) {
return String(value ?? '').replace(/[\\()]/g, (char) => `\\${char}`);
}
function toLatin1(value) {
const replacements = { '—': '-', '–': '-', '’': "'", '‘': "'", '“': '"', '”': '"', '…': '...', '·': '-', '×': 'x', '♥': 'C', '♦': 'K', '♠': 'P', '♣': 'T' };
return String(value ?? '')
.replace(/[—–’‘“”…·×♥♦♠♣]/g, (char) => replacements[char])
.replace(/[^\x00-\xFF]/g, '?');
}
function buildPdf(report) {
const lines = [];
let y = PAGE.height - PAGE.margin;
const pages = [];
let current = [];
const breakPage = () => {
pages.push(current.join('\n'));
current = [];
y = PAGE.height - PAGE.margin;
};
const write = (text, { size = 11, bold = false, gap = 16 } = {}) => {
if (y - gap < PAGE.margin) breakPage();
current.push(
`BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${PAGE.margin} ${y} Tm (${pdfString(toLatin1(text))}) Tj ET`,
);
y -= gap;
};
const rule = () => {
if (y - 8 < PAGE.margin) breakPage();
current.push(`0.75 w 0.75 0.75 0.75 RG ${PAGE.margin} ${y + 4} m ${PAGE.width - PAGE.margin} ${y + 4} l S`);
y -= 8;
};
const columns = (cells, widths, { bold = false, size = 11, gap = 15 } = {}) => {
if (y - gap < PAGE.margin) breakPage();
let x = PAGE.margin;
cells.forEach((cell, index) => {
current.push(
`BT /${bold ? 'F2' : 'F1'} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfString(toLatin1(cell))}) Tj ET`,
);
x += widths[index];
});
y -= gap;
};
write(report.title, { size: 20, bold: true, gap: 26 });
if (report.subtitle) write(report.subtitle, { size: 10, gap: 20 });
if (report.winner) write(report.winner, { size: 13, bold: true, gap: 24 });
write(report.standingsTitle, { size: 13, bold: true, gap: 18 });
rule();
const usable = PAGE.width - 2 * PAGE.margin;
const standingWidths = [50, usable - 150, 100];
columns(report.standingsHeader, standingWidths, { bold: true, size: 10 });
rule();
report.standings.forEach((cells) => columns(cells, standingWidths));
if (report.rounds.length) {
y -= 14;
write(report.roundsTitle, { size: 13, bold: true, gap: 18 });
rule();
const width = usable / report.roundsHeader.length;
const roundWidths = report.roundsHeader.map(() => width);
columns(report.roundsHeader, roundWidths, { bold: true, size: 10 });
rule();
report.rounds.forEach((cells) => columns(cells, roundWidths, { size: 10 }));
}
pages.push(current.join('\n'));
const objects = [];
const pageCount = pages.length;
const pageIds = pages.map((_, index) => 4 + index * 2);
objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageCount} >>`;
objects[3] = '<< /Font << /F1 100 0 R /F2 101 0 R >> >>';
pages.forEach((content, index) => {
const id = pageIds[index];
objects[id] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources 3 0 R /Contents ${id + 1} 0 R >>`;
objects[id + 1] = `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
});
objects[100] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
objects[101] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
const used = objects.map((value, index) => (value === undefined ? null : index)).filter((index) => index !== null);
const maxId = Math.max(...used);
let body = '%PDF-1.4\n';
const offsets = {};
for (const id of used) {
offsets[id] = body.length;
body += `${id} 0 obj\n${objects[id]}\nendobj\n`;
}
const xrefAt = body.length;
let xref = `xref\n0 ${maxId + 1}\n0000000000 65535 f \n`;
for (let id = 1; id <= maxId; id += 1) {
xref += offsets[id] === undefined
? '0000000000 65535 f \n'
: `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
}
const trailer = `trailer\n<< /Size ${maxId + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
return latin1Bytes(body + xref + trailer);
}

// ---- src/view-games.js -----------------------------------------------
function newGameView() {
const presetId = state.newPresetId || PRESETS[0].id;
const preset = getPreset(presetId);
const config = state.newConfig || presetConfig(preset);
const isTeam = config.entrantLabel === 'team';
const [min, max] = preset.players;
if (!state.newGameTouched) {
state.newGameNames = isTeam
? withoutMe(state.newGameNames, myName())
: withMeFirst(state.newGameNames, myName());
}
while (state.newGameNames.length < min) state.newGameNames.push('');
const names = state.newGameNames.slice(0, Math.max(min, Math.min(state.newGameNames.length, max)));
const fixed = isTeam ? [] : rosterForNew();
const known = fixed.length ? fixed : [...new Set([isTeam ? '' : myName(), ...recentNames(state.games)].filter(Boolean))];
const nameRows = names
.map(
(value, index) => `
        <div class="score-row score-row--name">
          <input type="text" data-name-index="${index}" ${known.length ? 'list="known-names"' : ''} value="${escapeHtml(value)}"
                 placeholder="${escapeHtml(t(isTeam ? 'new.teamName' : 'new.playerName', { n: index + 1 }))}"
                 aria-label="${escapeHtml(t(isTeam ? 'new.teamName' : 'new.playerName', { n: index + 1 }))}" />
          <button type="button" class="button button--small button--ghost" data-remove-name="${index}"
                  aria-label="${escapeHtml(t('lists.dropPerson'))}" title="${escapeHtml(t('lists.dropPerson'))}"
                  ${names.length <= min ? 'disabled' : ''}>✕</button>
        </div>`,
)
.join('');
return `
    ${flashHtml()}
    <div class="spread page-head">
      ${backButtonHtml('#/games')}
      <h1>${escapeHtml(t('new.title'))}</h1>
    </div>

    <form id="new-game" class="card stack">
      <label>
        ${escapeHtml(t('new.game'))}
        <select id="preset">
          ${PRESET_GROUPS.map((group) => {
const games = PRESETS.filter((item) => item.group === group);
if (!games.length) return '';
return `<optgroup label="${escapeHtml(t(`group.${group}`))}">${games
.map(
(item) =>
`<option value="${item.id}" ${item.id === presetId ? 'selected' : ''}>${escapeHtml(presetLabel(item))}</option>`,
)
.join('')}</optgroup>`;
}).join('')}
        </select>
      </label>
      <p class="notes">${escapeHtml(t(preset.notesKey))}</p>

      <label>
        ${escapeHtml(t('new.customName'))}
        <input type="text" id="game-name" value="${escapeHtml(state.newName || '')}" placeholder="${escapeHtml(presetLabel(preset))}" />
      </label>

      ${willBeInHtml()}

      <div class="stack">
        <h2 class="h3">${escapeHtml(t(isTeam ? 'new.teams' : 'new.players'))}</h2>
        <div class="score-rows">${nameRows}</div>
        ${
known.length
? `<datalist id="known-names">${known.map((name) => `<option value="${escapeHtml(name)}"></option>`).join('')}</datalist>`
: ''
}
        <button type="button" class="button button--small" id="add-name" ${names.length >= max ? 'disabled' : ''}>
          + ${escapeHtml(t(isTeam ? 'action.addTeam' : 'action.addPlayer'))}
        </button>
      </div>

      <div class="stack">
        <h2 class="h3">${escapeHtml(t('new.rules'))}</h2>
        <div class="field-grid">
          <label>
            ${escapeHtml(t('new.direction'))}
            <select id="direction">
              <option value="low" ${config.direction === 'low' ? 'selected' : ''}>${escapeHtml(t('new.directionLow'))}</option>
              <option value="high" ${config.direction === 'high' ? 'selected' : ''}>${escapeHtml(t('new.directionHigh'))}</option>
            </select>
          </label>
          <label>
            ${escapeHtml(t('new.endMode'))}
            <select id="end-mode">
              <option value="threshold" ${config.endMode === 'threshold' ? 'selected' : ''}>${escapeHtml(t('new.endThreshold'))}</option>
              <option value="rounds" ${config.endMode === 'rounds' ? 'selected' : ''}>${escapeHtml(t('new.endRounds'))}</option>
              <option value="manual" ${config.endMode === 'manual' ? 'selected' : ''}>${escapeHtml(t('new.endManual'))}</option>
            </select>
          </label>
          ${
config.endMode === 'threshold'
? `<label>${escapeHtml(t('new.target'))}
                   <input type="number" id="target" step="1" value="${config.target ?? ''}" />
                 </label>`
: ''
}
          ${
config.endMode === 'rounds'
? `<label>${escapeHtml(t('new.roundsCount'))}
                   <input type="number" id="rounds" step="1" min="1" value="${config.rounds ?? ''}" />
                 </label>`
: ''
}
          <label>
            ${escapeHtml(t('new.roundSum'))}
            <input type="number" id="round-sum" step="1" value="${config.roundSum ?? ''}" />
            <span class="field-hint">${escapeHtml(t('new.roundSumHint'))}</span>
          </label>
        </div>
        <label class="checkbox">
          <input type="checkbox" id="allow-negative" ${config.allowNegative ? 'checked' : ''} />
          ${escapeHtml(t('new.allowNegative'))}
        </label>
      </div>

      <button type="submit" class="button button--primary button--block">${escapeHtml(t('new.start'))}</button>
    </form>`;
}
function roundFormHtml(game) {
const preset = getPreset(game.presetId);
if (preset?.calculator === 'tarot') {
if (!state.deal) state.deal = emptyDeal(game);
return tarotFormHtml(game);
}
const editing = state.editingRoundId ? game.rounds.find((r) => r.id === state.editingRoundId) : null;
const index = editing ? game.rounds.indexOf(editing) + 1 : game.rounds.length + 1;
const rows = game.players
.map((player) => {
const value = editing && Number.isFinite(editing.scores[player.id]) ? editing.scores[player.id] : '';
const counter = preset?.helper
? `<button type="button" class="button button--small counter-button"
                   data-helper="${escapeHtml(player.id)}" title="${escapeHtml(t('helper.open'))}"
                   aria-label="${escapeHtml(t('helper.title', { name: player.name }))}">🂠</button>`
: '';
return `
        <div class="score-row ${preset?.helper ? 'score-row--counter' : ''}">
          <label class="score-row__name" for="score-${escapeHtml(player.id)}">${escapeHtml(player.name)}</label>
          ${counter}
          <input type="number" step="1" inputmode="numeric" id="score-${escapeHtml(player.id)}"
                 data-score="${escapeHtml(player.id)}" value="${value}" />
        </div>`;
})
.join('');
const metaField = preset?.meta
? `<label>
         ${escapeHtml(t(preset.meta.labelKey))}
         <select id="round-meta">
           <option value="">${escapeHtml(t('meta.none'))}</option>
           ${preset.meta.options
.map(
(option) =>
`<option value="${escapeHtml(option.value)}" ${editing?.meta === option.value ? 'selected' : ''}>${escapeHtml(option.label)}</option>`,
)
.join('')}
         </select>
       </label>`
: '';
const dealer = getPreset(game.presetId)?.group === 'cards' ? dealerFor(game, index - 1) : null;
return `
    <form id="round-form" class="card stack">
      <h2>${escapeHtml(editing ? t('game.editRound', { n: index }) : t('game.newRound', { n: index }))}</h2>
      ${dealer ? `<p class="muted small">${escapeHtml(t('game.dealer', { name: dealer.name }))}</p>` : ''}
      <div class="score-rows">${rows}</div>
      <p class="banner banner--warn" id="round-issues" hidden></p>
      <div class="sum-line">
        <span id="sum-line"></span>
        <button type="button" class="button button--small" id="complete" hidden>${escapeHtml(t('action.complete'))}</button>
      </div>
      ${metaField}
      <label>
        ${escapeHtml(t('game.note'))}
        <input type="text" id="round-note" value="${escapeHtml(editing?.note || '')}" />
      </label>
      <div class="row">
        <button type="submit" class="button button--primary">
          ${escapeHtml(editing ? t('action.saveRound') : t('action.addRound'))}
        </button>
        ${
editing
? `<button type="button" class="button" id="cancel-edit">${escapeHtml(t('action.cancel'))}</button>
               <button type="button" class="button button--danger" id="delete-round">${escapeHtml(t('action.deleteRound'))}</button>`
: game.rounds.length
? `<button type="button" class="button button--ghost" id="undo">${escapeHtml(t('action.undo'))}</button>`
: ''
}
      </div>
    </form>`;
}
function scoreTableHtml(game) {
const preset = getPreset(game.presetId);
const totalsById = totals(game);
const metaLabel = preset?.meta && game.rounds.some((round) => round.meta) ? t(preset.meta.labelKey) : null;
const metaText = (round) =>
preset?.meta ? preset.meta.options.find((o) => o.value === round.meta)?.label || '' : '';
return `
    <div class="table-wrap">
      <table class="scores">
        <thead>
          <tr>
            <th>${escapeHtml(t('game.round'))}</th>
            ${game.players.map((player) => `<th>${escapeHtml(player.name)}</th>`).join('')}
            ${metaLabel ? `<th>${escapeHtml(metaLabel)}</th>` : ''}
          </tr>
        </thead>
        <tbody>
          ${game.rounds
.map(
(round, index) => `
              <tr class="round-edit" data-edit-round="${escapeHtml(round.id)}" tabindex="0"
                  title="${escapeHtml(t('action.edit'))}">
                <td>${index + 1}${round.note ? ` <span class="muted small">· ${escapeHtml(round.note)}</span>` : ''}</td>
                ${game.players
.map((player) => `<td>${roundScore(round, player.id)}</td>`)
.join('')}
                ${metaLabel ? `<td class="meta-cell">${escapeHtml(metaText(round))}</td>` : ''}
              </tr>`,
)
.join('')}
        </tbody>
        <tfoot>
          <tr>
            <td>${escapeHtml(t('game.total'))}</td>
            ${game.players.map((player) => `<td>${totalsById[player.id]}</td>`).join('')}
            ${metaLabel ? '<td></td>' : ''}
          </tr>
        </tfoot>
      </table>
    </div>`;
}
function gameView(game) {
const status = gameStatus(game);
const preset = getPreset(game.presetId);
const played = game.rounds.length > 0;
const winners = new Set(status.finished ? status.winners.map((row) => row.id) : []);
let remainingText = '';
if (!status.finished && Number.isFinite(status.remaining)) {
remainingText = game.config.endMode === 'threshold'
? t('game.remainingThreshold', { count: status.remaining })
: t('game.remainingRounds', { count: status.remaining });
}
const title = gameTitle(game);
const kind = preset ? presetLabel(preset) : '';
const subtitle = [
kind && kind !== title ? kind : '',
t('home.rounds', { count: game.rounds.length }),
status.finished ? t('game.over') : '',
].filter(Boolean).join(' · ');
const standingsHtml = `
    <section class="section card game-standings">
      <div class="section__head">
        <h2>${escapeHtml(t(status.finished ? 'game.finalStandings' : 'game.standings'))}</h2>
        ${remainingText ? `<span class="muted small">${escapeHtml(remainingText)}</span>` : ''}
      </div>
      ${status.finished && status.winners.length
? `<p class="game-standings__win">${escapeHtml(t(status.winners.length > 1 ? 'home.winners' : 'home.winner', {
name: status.winners.map((row) => row.name).join(', '),
}))}</p>`
: ''}
      <div class="standings">
        ${status.standings
.map((row) => {
const won = winners.has(row.id);
const lead = played && row.rank === 1;
return `
            <div class="standing ${lead ? 'standing--leader' : ''} ${won ? 'standing--winner' : ''}">
              <span class="standing__rank">${won ? '<span aria-hidden="true">🏆</span>' : played ? row.rank : ''}</span>
              <span class="standing__name">${escapeHtml(row.name)}</span>
              <span>
                <span class="standing__total">${row.total}</span>
                ${row.gap ? `<span class="standing__gap"> ${escapeHtml(t('game.gap', { gap: row.gap }))}</span>` : ''}
              </span>
            </div>`;
})
.join('')}
      </div>
      ${status.finished
? `<div class="row">
             <button type="button" class="button button--primary" id="replay">${escapeHtml(t('action.replay'))}</button>
           </div>`
: ''}
    </section>`;
return `
    ${flashHtml()}
    <div class="spread page-head">
      ${backButtonHtml('#/games')}
      <div>
        <h1>${escapeHtml(title)}</h1>
        <p class="muted small">${escapeHtml(subtitle)}</p>
      </div>
    </div>

    ${eventLinkHtml(game)}

    ${shareBarHtml(state.remote ? `<button type="button" class="button button--primary" id="share">${escapeHtml(t('action.share'))}</button>` : '', inGroupHtml(game))}

    ${standingsHtml}

    ${
status.finished && !state.editingRoundId
? `<details class="details game-more"><summary>${escapeHtml(t('game.addAnyway'))}</summary>${roundFormHtml(game)}</details>`
: roundFormHtml(game)
}

    ${played
? `<section class="section">
           <div class="section__head"><h2>${escapeHtml(t('game.perRound'))}</h2></div>
           ${scoreTableHtml(game)}
           <p class="muted small">${escapeHtml(t('game.tapToEdit'))}</p>
         </section>`
: ''}

    ${attachedHtml(game)}

    ${actionsHtml(`
        <button type="button" class="button button--small" id="toggle-finish">
          ${escapeHtml(game.finishedAt ? t('action.reopen') : t('action.finish'))}
        </button>
        ${status.finished ? '' : `<button type="button" class="button button--small" id="replay">${escapeHtml(t('action.replay'))}</button>`}
        <button type="button" class="button button--small" id="recap">${escapeHtml(t('action.recap'))}</button>
        ${
EXPORT_MODE === 'download'
? `<button type="button" class="button button--small" id="export-docx">${escapeHtml(t('action.exportDocx'))}</button>
               <button type="button" class="button button--small" id="export-pdf">${escapeHtml(t('action.exportPdf'))}</button>`
: ''
}`, `
        <button type="button" class="button button--small button--ghost" id="rename">${escapeHtml(t('action.rename'))}</button>
        ${chainButtonsHtml(game)}
        <button type="button" class="button button--small button--ghost" id="game-archive">
          ${escapeHtml(game.archivedAt ? t('archive.back') : t('archive.put'))}
        </button>
        <button type="button" class="button button--small button--danger" id="delete-game">${escapeHtml(t('action.delete'))}</button>`)}

    ${preset ? `<p class="notes">${escapeHtml(t(preset.notesKey))}</p>` : ''}`;
}
function readScores(game) {
const scores = {};
for (const player of game.players) {
const input = view.querySelector(`[data-score="${player.id}"]`);
scores[player.id] = parseScore(input?.value);
}
return scores;
}
function refreshSumLine(game) {
const line = view.querySelector('#sum-line');
const completeButton = view.querySelector('#complete');
if (!line) return;
const scores = readScores(game);
const entered = Object.values(scores).reduce(
(sum, value) => sum + (Number.isFinite(value) ? value : 0),
0,
);
const expected = game.config.roundSum;
if (Number.isFinite(expected)) {
line.textContent = t('game.sumExpected', { sum: entered, expected });
const complete = game.players.every((player) => Number.isFinite(scores[player.id]));
line.parentElement.classList.toggle('sum-line--ok', complete && entered === expected);
line.parentElement.classList.toggle('sum-line--off', complete && entered !== expected);
} else {
line.textContent = t('game.sum', { sum: entered });
}
if (completeButton) {
const suggestion = completingScore(game, scores);
completeButton.hidden = !suggestion;
completeButton.dataset.playerId = suggestion?.playerId || '';
completeButton.dataset.value = suggestion ? String(suggestion.value) : '';
}
}
function describeIssue(issue) {
if (issue.code === 'missing') return t('warn.missing', { players: issue.players.join(', ') });
if (issue.code === 'sum') return t('warn.sum', { sum: issue.sum, expected: issue.expected });
return t(`error.${issue.code}`, { player: issue.player });
}
async function submitRound(game) {
const scores = readScores(game);
const result = validateRound(game, scores);
const issues = view.querySelector('#round-issues');
if (!result.ok) {
if (issues) {
issues.textContent = result.errors.map(describeIssue).join(' ');
issues.hidden = false;
}
return;
}
if (issues) issues.hidden = true;
if (result.warnings.length) {
const message = `${result.warnings.map(describeIssue).join('\n')}\n\n${t('game.confirmWarnings')}`;
const accepted = await ask(message, { confirmLabel: t('action.save') });
if (!accepted) return;
}
const meta = view.querySelector('#round-meta')?.value || null;
const note = view.querySelector('#round-note')?.value.trim() || '';
const next = state.editingRoundId
? updateRound(game, state.editingRoundId, { scores, meta, note })
: addRound(game, { scores, meta, note });
state.editingRoundId = null;
replaceGame(next);
render();
}
function bindNewGame() {
const form = view.querySelector('#new-game');
if (!form) return;
const snapshotNames = () => {
view.querySelectorAll('[data-name-index]').forEach((input) => {
state.newGameNames[Number(input.dataset.nameIndex)] = input.value;
});
};
view.querySelectorAll('[data-name-index]').forEach((input) => {
input.addEventListener('input', () => {
state.newGameTouched = true;
});
});
const readConfigFromForm = () => ({
direction: view.querySelector('#direction').value,
endMode: view.querySelector('#end-mode').value,
target: view.querySelector('#target')
? parseIntOrNull(view.querySelector('#target').value)
: state.newConfig?.target ?? null,
rounds: view.querySelector('#rounds')
? parseIntOrNull(view.querySelector('#rounds').value)
: state.newConfig?.rounds ?? null,
roundSum: parseIntOrNull(view.querySelector('#round-sum')?.value),
allowNegative: view.querySelector('#allow-negative').checked,
entrantLabel: getPreset(view.querySelector('#preset').value)?.entrantLabel || 'player',
});
view.querySelector('#preset').addEventListener('change', (event) => {
snapshotNames();
const preset = getPreset(event.target.value);
state.newPresetId = preset.id;
state.newConfig = presetConfig(preset);
state.newGameNames = state.newGameNames.slice(0, preset.players[1]);
render();
});
view.querySelector('#end-mode')?.addEventListener('change', () => {
snapshotNames();
state.newName = view.querySelector('#game-name').value;
state.newConfig = readConfigFromForm();
render();
view.querySelector('#end-mode')?.focus();
});
view.querySelector('#add-name')?.addEventListener('click', () => {
snapshotNames();
state.newName = view.querySelector('#game-name').value;
state.newConfig = readConfigFromForm();
state.newGameNames.push('');
render();
});
view.querySelectorAll('[data-new-group]').forEach((chip) => {
chip.addEventListener('click', () => {
snapshotNames();
state.newName = view.querySelector('#game-name').value;
state.newConfig = readConfigFromForm();
state.newGroupChoice = { touched: true, id: chip.dataset.newGroup || null };
render();
});
});
view.querySelectorAll('[data-remove-name]').forEach((button) => {
button.addEventListener('click', () => {
snapshotNames();
state.newName = view.querySelector('#game-name').value;
state.newConfig = readConfigFromForm();
state.newGameNames.splice(Number(button.dataset.removeName), 1);
render();
});
});
form.addEventListener('submit', async (event) => {
event.preventDefault();
snapshotNames();
const presetId = state.newPresetId || PRESETS[0].id;
const preset = getPreset(presetId);
const config = readConfigFromForm();
const [min, max] = preset.players;
let names = state.newGameNames
.slice(0, max)
.map((name, index) => (name || '').trim() || t(config.entrantLabel === 'team' ? 'new.teamName' : 'new.playerName', { n: index + 1 }));
const roster = config.entrantLabel === 'team' ? [] : rosterForNew();
if (roster.length) {
const { group } = destinationForNew();
const mine = myNameIn(group.id);
const listed = names.map((name) => rosterName(group.id, name)
|| (mine && name.toLowerCase() === myName().toLowerCase() ? mine : ''));
if (listed.some((name) => !name)) {
flash(t('roster.gameNames', { name: group.name, names: roster.join(', ') }), 'error');
render();
return;
}
names = listed;
}
if (names.length < min || names.length > max) {
flash(t('new.errorPlayers', { min, max, label: t(config.entrantLabel === 'team' ? 'new.teams' : 'new.players').toLowerCase() }), 'error');
render();
return;
}
if (new Set(names.map((name) => name.toLowerCase())).size !== names.length) {
flash(t('new.errorNames'), 'error');
render();
return;
}
const game = landing(createGame({
presetId,
names,
overrides: config,
name: view.querySelector('#game-name').value,
}));
state.games = [...state.games, game];
persist(game);
resetGroupChoice();
state.newGameNames = ['', '', ''];
state.newGameTouched = false;
state.newPresetId = null;
state.newConfig = null;
state.newName = '';
navigate(`#/game/${game.id}`);
});
}
let counterEntry = emptyHelperEntry();
function emptyDeal(game) {
return {
takerId: game.players[0]?.id || null,
partnerId: null,
contract: 'garde',
oudlers: 1,
points: null,
petitAuBout: 'none',
poignee: 'none',
chelem: 'none',
};
}
function tarotFormHtml(game) {
const editing = state.editingRoundId
? game.rounds.find((round) => round.id === state.editingRoundId)
: null;
const index = editing ? game.rounds.indexOf(editing) + 1 : game.rounds.length + 1;
const threshold = THRESHOLDS[state.deal.oudlers];
const complete = isCompleteDeal(game.players, state.deal);
const result = complete ? scoreDeal(game.players, state.deal) : null;
const options = (items, selected, label) =>
items.map((item) => `<option value="${item.id}" ${item.id === selected ? 'selected' : ''}>${escapeHtml(label(item))}</option>`).join('');
const playerOptions = (selected, extra = '') =>
extra + game.players
.map((player) => `<option value="${escapeHtml(player.id)}" ${player.id === selected ? 'selected' : ''}>${escapeHtml(player.name)}</option>`)
.join('');
return `
    <form id="round-form" class="card stack">
      <h2>${escapeHtml(editing ? t('game.editRound', { n: index }) : t('game.newRound', { n: index }))}</h2>

      <div class="field-grid">
        <label>${escapeHtml(t('tarot.taker'))}
          <select id="deal-taker">${playerOptions(state.deal.takerId)}</select>
        </label>
        ${
game.players.length === 5
? `<label>${escapeHtml(t('tarot.partner'))}
                 <select id="deal-partner">
                   <option value="">${escapeHtml(t('tarot.alone'))}</option>
                   ${playerOptions(state.deal.partnerId)}
                 </select>
               </label>`
: ''
}
        <label>${escapeHtml(t('tarot.contract'))}
          <select id="deal-contract">${options(CONTRACTS, state.deal.contract, (c) => `${t(`tarot.${c.id}`)} ×${c.multiplier}`)}</select>
        </label>
        <label>${escapeHtml(t('tarot.oudlers'))}
          <select id="deal-oudlers">
            ${[0, 1, 2, 3].map((n) => `<option value="${n}" ${n === state.deal.oudlers ? 'selected' : ''}>${n} — ${THRESHOLDS[n]} ${escapeHtml(t('tarot.pointsNeeded'))}</option>`).join('')}
          </select>
        </label>
        <label>${escapeHtml(t('tarot.points', { max: TOTAL_POINTS }))}
          <input type="number" id="deal-points" inputmode="numeric" step="1" min="0" max="${TOTAL_POINTS}"
                 value="${Number.isFinite(state.deal.points) ? state.deal.points : ''}" />
        </label>
        <label>${escapeHtml(t('tarot.petitAuBout'))}
          <select id="deal-petit">
            ${['none', 'taker', 'defence'].map((id) => `<option value="${id}" ${id === state.deal.petitAuBout ? 'selected' : ''}>${escapeHtml(t(`tarot.petit.${id}`))}</option>`).join('')}
          </select>
        </label>
        <label>${escapeHtml(t('tarot.poignee'))}
          <select id="deal-poignee">${options(POIGNEES, state.deal.poignee, (p) => `${t(`tarot.poignee.${p.id}`)}${p.value ? ` (+${p.value})` : ''}`)}</select>
        </label>
        <label>${escapeHtml(t('tarot.chelem'))}
          <select id="deal-chelem">${options(CHELEMS, state.deal.chelem, (c) => t(`tarot.chelem.${c.id}`))}</select>
        </label>
      </div>

      ${
result
? `<div class="deal-result ${result.won ? 'deal-result--won' : 'deal-result--lost'}">
               <strong>${escapeHtml(t(result.won ? 'tarot.made' : 'tarot.failed', {
gap: Math.abs(result.gap),
}))}</strong>
               <span class="small">${escapeHtml(t('tarot.sum', {
base: 25,
gap: Math.abs(result.gap),
petit: result.breakdown.petit ? (result.breakdown.petit > 0 ? ` + 10` : ` − 10`) : '',
multiplier: result.multiplier,
extra: [
result.breakdown.poignee ? `${result.breakdown.poignee > 0 ? '+' : '−'} ${Math.abs(result.breakdown.poignee)}` : '',
result.breakdown.chelem ? `${result.breakdown.chelem > 0 ? '+' : '−'} ${Math.abs(result.breakdown.chelem)}` : '',
].filter(Boolean).map((piece) => ` ${piece}`).join(''),
amount: result.amount,
}))}</span>
               <div class="deal-scores">
                 ${game.players.map((player) => `<span><b>${escapeHtml(player.name)}</b> ${result.scores[player.id] > 0 ? '+' : ''}${result.scores[player.id]}</span>`).join('')}
               </div>
             </div>`
: `<p class="muted small">${escapeHtml(t('tarot.needPoints'))}</p>`
}

      <label>${escapeHtml(t('game.note'))}
        <input type="text" id="round-note" value="${escapeHtml(editing?.note || '')}" />
      </label>

      <div class="row">
        <button type="submit" class="button button--primary" ${complete ? '' : 'disabled'}>
          ${escapeHtml(editing ? t('action.saveRound') : t('action.addRound'))}
        </button>
        ${
editing
? `<button type="button" class="button" id="cancel-edit">${escapeHtml(t('action.cancel'))}</button>
               <button type="button" class="button button--danger" id="delete-round">${escapeHtml(t('action.deleteRound'))}</button>`
: game.rounds.length
? `<button type="button" class="button button--ghost" id="undo">${escapeHtml(t('action.undo'))}</button>`
: ''
}
      </div>
    </form>`;
}
function renderCounter(helper, player) {
const dialog = document.getElementById('counter-dialog');
const total = helperTotal(helper, counterEntry);
dialog.querySelector('#counter-title').textContent = t('helper.title', { name: player.name });
dialog.querySelector('#counter-total').textContent = t('helper.total', { total });
dialog.querySelector('#counter-count').textContent = t('helper.cards', {
count: counterEntry.cards.length,
});
dialog.querySelector('#counter-values').innerHTML = helper.values
.map((value) => {
const count = cardCount(counterEntry, value);
const label = helper.labels?.[value] ?? value;
return `
        <button type="button" class="card-button ${count ? 'card-button--picked' : ''}"
                data-card="${value}">
          <span>${escapeHtml(String(label))}</span>
          ${count > 1 ? `<small>×${count}</small>` : ''}
        </button>`;
})
.join('');
dialog.querySelector('#counter-toggles').innerHTML = (helper.toggles || [])
.map(
(item) => `
        <label class="checkbox">
          <input type="checkbox" data-switch="${escapeHtml(item.key)}"
                 ${counterEntry.toggles[item.key] ? 'checked' : ''} />
          ${escapeHtml(t(item.labelKey))}
        </label>`,
)
.join('');
dialog.querySelector('#counter-undo').disabled = counterEntry.cards.length === 0;
dialog.querySelector('#counter-apply').disabled = isEmptyEntry(counterEntry);
}
function openCounter(game, playerId) {
const helper = getPreset(game.presetId)?.helper;
const player = game.players.find((item) => item.id === playerId);
if (!helper || !player) return;
let dialog = document.getElementById('counter-dialog');
if (!dialog) {
dialog = document.createElement('dialog');
dialog.id = 'counter-dialog';
dialog.className = 'dialog';
dialog.innerHTML = `
      <div class="stack">
        <h2 id="counter-title"></h2>
        <p class="muted small" id="counter-hint"></p>
        <div class="counter-readout">
          <strong id="counter-total"></strong>
          <span class="muted small" id="counter-count"></span>
        </div>
        <div class="card-grid" id="counter-values"></div>
        <div class="stack" id="counter-toggles"></div>
        <div class="row">
          <button type="button" class="button button--primary" id="counter-apply"></button>
          <button type="button" class="button button--small" id="counter-undo"></button>
          <button type="button" class="button button--small" id="counter-clear"></button>
          <button type="button" class="button button--small button--ghost" id="counter-close"></button>
        </div>
      </div>`;
document.body.append(dialog);
}
const fresh = dialog.cloneNode(true);
dialog.replaceWith(fresh);
dialog = fresh;
counterEntry = emptyHelperEntry();
dialog.querySelector('#counter-hint').textContent = helper.hintKey ? t(helper.hintKey) : '';
dialog.querySelector('#counter-apply').textContent = t('helper.apply');
dialog.querySelector('#counter-undo').textContent = t('helper.undo');
dialog.querySelector('#counter-clear').textContent = t('helper.clear');
dialog.querySelector('#counter-close').textContent = t('action.close');
dialog.querySelector('#counter-values').addEventListener('click', (event) => {
const button = event.target.closest('[data-card]');
if (!button) return;
counterEntry = tapCard(helper, counterEntry, Number(button.dataset.card));
renderCounter(helper, player);
});
dialog.querySelector('#counter-toggles').addEventListener('change', (event) => {
const box = event.target.closest('[data-switch]');
if (!box) return;
counterEntry = toggleSwitch(counterEntry, box.dataset.switch);
renderCounter(helper, player);
});
dialog.querySelector('#counter-undo').addEventListener('click', () => {
counterEntry = undoCard(counterEntry);
renderCounter(helper, player);
});
dialog.querySelector('#counter-clear').addEventListener('click', () => {
counterEntry = emptyHelperEntry();
renderCounter(helper, player);
});
dialog.querySelector('#counter-close').addEventListener('click', () => dialog.close());
dialog.querySelector('#counter-apply').addEventListener('click', () => {
const input = view.querySelector(`[data-score="${player.id}"]`);
if (input) input.value = String(helperTotal(helper, counterEntry));
dialog.close();
refreshSumLine(game);
});
renderCounter(helper, player);
dialog.showModal();
}
function bindTarot(game) {
const fields = {
'#deal-taker': (v) => { state.deal.takerId = v; },
'#deal-partner': (v) => { state.deal.partnerId = v || null; },
'#deal-contract': (v) => { state.deal.contract = v; },
'#deal-oudlers': (v) => { state.deal.oudlers = Number(v); },
'#deal-points': (v) => { state.deal.points = v === '' ? null : Number(v); },
'#deal-petit': (v) => { state.deal.petitAuBout = v; },
'#deal-poignee': (v) => { state.deal.poignee = v; },
'#deal-chelem': (v) => { state.deal.chelem = v; },
};
for (const [selector, apply] of Object.entries(fields)) {
const field = view.querySelector(selector);
field?.addEventListener('input', (event) => {
apply(event.target.value);
const active = document.activeElement?.id;
const caret = document.activeElement?.selectionStart ?? null;
render();
const again = active ? view.querySelector(`#${active}`) : null;
if (again) {
again.focus();
if (caret !== null && again.setSelectionRange) {
try { again.setSelectionRange(caret, caret); } catch {   }
}
}
});
}
}
function submitDeal(game) {
if (!isCompleteDeal(game.players, state.deal)) return;
const { scores } = scoreDeal(game.players, state.deal);
const note = view.querySelector('#round-note')?.value.trim() || '';
const meta = JSON.stringify(state.deal);
const next = state.editingRoundId
? updateRound(game, state.editingRoundId, { scores, meta, note })
: addRound(game, { scores, meta, note });
state.editingRoundId = null;
state.deal = emptyDeal(game);
replaceGame(next);
render();
}
function fileNameFor(game, extension) {
const base = `${gameTitle(game)} ${formatDate(game.updatedAt)}`
.replace(/[^\p{L}\p{N} _-]/gu, '')
.trim()
.replace(/\s+/g, '-');
return `${base || 'marque-points'}.${extension}`;
}
function reportFor(game) {
const status = gameStatus(game);
const preset = getPreset(game.presetId);
return {
title: gameTitle(game),
subtitle: [
preset ? presetLabel(preset) : '',
formatDate(game.updatedAt),
t('home.rounds', { count: game.rounds.length }),
].filter(Boolean).join(' · '),
winner: status.finished && status.winners.length
? t(status.winners.length > 1 ? 'home.winners' : 'home.winner', {
name: status.winners.map((row) => row.name).join(', '),
})
: '',
standingsTitle: t('game.standings'),
standingsHeader: [t('game.rank'), t('new.players'), t('game.total')],
standings: status.standings.map((row) => [String(row.rank), row.name, String(row.total)]),
roundsTitle: t('game.perRound'),
roundsHeader: [t('game.round'), ...game.players.map((player) => player.name)],
rounds: game.rounds.map((round, index) => [
String(index + 1),
...game.players.map((player) => String(roundScore(round, player.id))),
]),
};
}
function openRenameDialog(game) {
const dialog = makeDialog();
dialog.innerHTML = `
    <form method="dialog" class="stack">
      <h2>${escapeHtml(t('rename.title'))}</h2>
      <p class="muted small">${escapeHtml(t('rename.hint'))}</p>
      <div class="stack">
        ${game.players
.map(
(player, index) => `
            <label>${escapeHtml(t(game.config.entrantLabel === 'team' ? 'new.teamName' : 'new.playerName', { n: index + 1 }))}
              <input type="text" data-rename="${escapeHtml(player.id)}" value="${escapeHtml(player.name)}" />
            </label>`,
)
.join('')}
      </div>
      <div class="row">
        <button type="button" class="button button--primary" id="rename-save">${escapeHtml(t('action.save'))}</button>
        <button type="button" class="button" id="rename-cancel">${escapeHtml(t('action.cancel'))}</button>
      </div>
    </form>`;
const close = () => dialog.close();
dialog.querySelector('#rename-cancel').addEventListener('click', close);
dialog.querySelector('#rename-save').addEventListener('click', () => {
let next = game;
dialog.querySelectorAll('[data-rename]').forEach((input) => {
next = renamePlayer(next, input.dataset.rename, input.value);
});
close();
if (next !== game) {
replaceGame(next);
render();
}
});
dialog.showModal();
}
function bindGame(game) {
const form = view.querySelector('#round-form');
const preset = getPreset(game.presetId);
if (preset?.calculator === 'tarot') {
bindTarot(game);
form?.addEventListener('submit', (event) => {
event.preventDefault();
submitDeal(game);
});
}
if (preset?.calculator !== 'tarot') {
form?.addEventListener('submit', (event) => {
event.preventDefault();
void submitRound(game);
});
form?.addEventListener('input', () => refreshSumLine(game));
refreshSumLine(game);
}
const inputs = [...view.querySelectorAll('[data-score]')];
inputs.forEach((input, index) => {
input.addEventListener('keydown', (event) => {
if (event.key !== 'Enter' || index === inputs.length - 1) return;
event.preventDefault();
inputs[index + 1].focus();
});
});
view.querySelectorAll('[data-helper]').forEach((button) => {
button.addEventListener('click', () => openCounter(game, button.dataset.helper));
});
view.querySelector('#complete')?.addEventListener('click', (event) => {
const { playerId, value } = event.currentTarget.dataset;
const input = view.querySelector(`[data-score="${playerId}"]`);
if (input) input.value = value;
refreshSumLine(game);
});
view.querySelector('#cancel-edit')?.addEventListener('click', () => {
state.editingRoundId = null;
if (preset?.calculator === 'tarot') state.deal = emptyDeal(game);
render();
});
view.querySelector('#delete-round')?.addEventListener('click', async () => {
const roundId = state.editingRoundId;
if (!(await ask(t('game.confirmDeleteRound'), { confirmLabel: t('action.delete'), danger: true }))) return;
replaceGame(removeRound(game, roundId));
state.editingRoundId = null;
render();
});
const openRound = (roundId) => {
state.editingRoundId = roundId;
if (preset?.calculator === 'tarot') {
const round = game.rounds.find((item) => item.id === roundId);
try {
const stored = JSON.parse(round?.meta || 'null');
state.deal = stored && typeof stored === 'object' ? stored : emptyDeal(game);
} catch {
state.deal = emptyDeal(game);
}
}
render();
view.querySelector('#round-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
};
view.querySelectorAll('[data-edit-round]').forEach((row) => {
row.addEventListener('click', () => openRound(row.dataset.editRound));
row.addEventListener('keydown', (event) => {
if (event.key === 'Enter' || event.key === ' ') {
event.preventDefault();
openRound(row.dataset.editRound);
}
});
});
view.querySelector('#undo')?.addEventListener('click', async () => {
const last = game.rounds[game.rounds.length - 1];
if (!last) return;
if (!(await ask(t('game.confirmDeleteRound'), { confirmLabel: t('action.delete'), danger: true }))) return;
state.editingRoundId = null;
replaceGame(removeRound(game, last.id));
render();
});
view.querySelector('#share')?.addEventListener('click', async (event) => {
const button = event.currentTarget;
let current = game;
if (!current.shared) {
button.disabled = true;
button.textContent = t('share.sending');
current = await startSharing(current);
if (!current) return;
replaceGame(current);
render();
}
const link = shareLink(location, current.id);
showCopyDialog({
title: t('share.title'),
hint: t('share.hint'),
text: t('share.text', { title: gameTitle(current), link }),
qr: true,
qrText: link,
send: true,
});
});
view.querySelector('#recap')?.addEventListener('click', () => {
showCopyDialog({
title: t('results.recapTitle'),
hint: t('results.recapHint'),
text: recapText(game, t, { title: gameTitle(game), withRounds: true }),
});
});
view.querySelector('#export-docx')?.addEventListener('click', () => {
download(fileNameFor(game, 'docx'), buildDocx(reportFor(game)),
'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
});
view.querySelector('#export-pdf')?.addEventListener('click', () => {
download(fileNameFor(game, 'pdf'), buildPdf(reportFor(game)), 'application/pdf');
});
view.querySelector('#game-archive')?.addEventListener('click', () => {
const next = archiveGame(game, !game.archivedAt);
flash(t(next.archivedAt ? 'archive.done' : 'archive.undone'));
replaceGame(next);
if (next.archivedAt) navigate('#/games');
else render();
});
view.querySelector('#replay')?.addEventListener('click', () => {
const next = replayGame(game);
state.games = [...state.games, next];
persist(next);
navigate(`#/game/${next.id}`);
});
view.querySelector('#rename')?.addEventListener('click', () => openRenameDialog(game));
view.querySelector('#toggle-finish')?.addEventListener('click', () => {
replaceGame(setFinished(game, !game.finishedAt));
render();
});
view.querySelector('#delete-game')?.addEventListener('click', async () => {
if (!(await ask(t('game.confirmDeleteGame'), { confirmLabel: t('action.delete'), danger: true }))) return;
state.games = state.games.filter((item) => item.id !== game.id);
forget(game.id, game);
navigate('#/games');
});
}

  return { THRESHOLDS, TOTAL_POINTS, CONTRACTS, POIGNEES, CHELEMS, contractMultiplier, scoreDeal, isCompleteDeal, recapText, zip, escapeXml, buildDocx, toLatin1, buildPdf, newGameView, gameView, bindNewGame, bindGame };
};
