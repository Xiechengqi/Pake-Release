const root = document.documentElement;
const rows = [...document.querySelectorAll('.app')];
const dialog = document.querySelector('dialog');
const field = dialog.querySelector('input');
const results = dialog.querySelector('.results');
const message = document.querySelector('[role=status]');
const system = matchMedia('(prefers-color-scheme: dark)');
let current;
let timer;

function theme(value) {
  root.dataset.theme = value || (system.matches ? 'dark' : 'light');
}
try {
  theme(localStorage.getItem('theme'));
} catch {
  theme();
}
document.querySelector('.theme').onclick = () => {
  theme(root.dataset.theme === 'dark' ? 'light' : 'dark');
  try {
    localStorage.setItem('theme', root.dataset.theme);
  } catch {
    // The current page still works with browser storage disabled.
  }
};

function select(row, scroll) {
  current = row;
  for (const item of rows) {
    item.querySelector('.toggle').setAttribute('aria-expanded', item === row);
    item.querySelector('.panel').hidden = item !== row;
  }
  if (row && scroll) row.scrollIntoView({ block: 'nearest' });
}

function fromHash() {
  const row = rows.find((item) => '#' + item.id === location.hash);
  select(row || rows[0], Boolean(row));
}

for (const row of rows) {
  row.querySelector('.toggle').onclick = () => {
    const next = current === row ? null : row;
    history.replaceState(null, '', next ? '#' + row.id : location.pathname + location.search);
    select(next, true);
  };
}

async function copy(button) {
  const target = document.getElementById(button.dataset.copy);
  button.disabled = true;
  clearTimeout(timer);
  try {
    await navigator.clipboard.writeText(target.textContent);
    message.textContent = button.title.slice(2) + '已复制';
  } catch {
    if (!target.getClientRects().length) {
      target.previousElementSibling.hidden = true;
      target.style.display = 'block';
      target.style.overflowWrap = 'anywhere';
    }
    getSelection().selectAllChildren(target);
    message.textContent = '浏览器未允许复制，请手动复制选中的内容。';
  } finally {
    button.disabled = false;
    timer = setTimeout(() => (message.textContent = ''), 2000);
  }
}
for (const button of document.querySelectorAll('[data-copy]')) {
  button.onclick = () => copy(button);
}

const matches = rows.map((row) => {
  const link = document.createElement('a');
  const title = document.createElement('span');
  title.textContent = row.querySelector('h2').textContent;
  link.append(row.querySelector('.avatar').cloneNode(true), title);
  link.href = '#' + row.id;
  link.dataset.query = [row.id, title.textContent, row.querySelector('.domain').textContent]
    .join(' ')
    .toLowerCase();
  link.onclick = (event) => {
    event.preventDefault();
    dialog.close();
    history.pushState(null, '', link.hash);
    select(row, true);
    row.querySelector('.toggle').focus({ preventScroll: true });
  };
  results.append(link);
  return link;
});

let visible, selected;
function choose(index) {
  selected = index;
  for (const item of matches) item.classList.toggle('active', item === visible[index]);
  visible[index]?.scrollIntoView({ block: 'nearest' });
}

function filter() {
  const query = field.value.trim().toLowerCase();
  visible = matches.filter((item) => {
    item.hidden = !item.dataset.query.includes(query);
    return !item.hidden;
  });
  dialog.querySelector('.empty').hidden = visible.length !== 0;
  choose(0);
}

function search() {
  field.value = '';
  dialog.showModal();
  field.focus();
  filter();
}
field.oninput = filter;
dialog.querySelector('button').onclick = () => dialog.close();
dialog.onclick = (event) => {
  if (event.target === dialog) dialog.close();
};
document.querySelector('.search').onclick = search;
if (/Mac/.test(navigator.platform)) {
  document.querySelector('kbd').textContent = '⌘ K';
  document.querySelector('.search').setAttribute('aria-label', '搜索应用 ⌘ K');
}
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    dialog.open ? dialog.close() : search();
  } else if (dialog.open && visible.length && !event.isComposing) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      field.focus();
      choose((selected + (event.key === 'ArrowDown' ? 1 : -1) + visible.length) % visible.length);
    } else if (event.key === 'Enter' && event.target === field) {
      event.preventDefault();
      visible[selected].click();
    }
  }
});
window.addEventListener('hashchange', fromHash);
root.classList.add('ready');
fromHash();
