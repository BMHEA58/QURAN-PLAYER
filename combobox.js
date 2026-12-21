'use strict';
/* مشغل القرآن الكريم — مربع اختيار قابل للبحث: القائمة تنسدل من خانة البحث */

const normalizeAr = s => String(s).toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();

function Combobox(input, list, {
  onSelect, emptyText = 'لا نتائج', isFavorite, onFavorite,
  favoriteLabel = () => 'أضف إلى المفضلة',
  unfavoriteLabel = () => 'إزالة من المفضلة'
} = {}) {
  let items = [], shown = [], active = -1, value = null, isOpen = false, typed = false, skipOpenOnFocus = false;
  const labelOf = v => { const it = items.find(i => i.value === v); return it ? it.label : ''; };

  function syncFavoriteButton(button, v) {
    const saved = !!isFavorite(v);
    const label = saved ? unfavoriteLabel() : favoriteLabel();
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', label);
    button.title = label;
  }

  function makeFavoriteButton(it) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'combo-favorite';
    button.dataset.favorite = '';
    syncFavoriteButton(button, it.value);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('ico');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
    use.setAttribute('href', '#i-star');
    svg.append(use);
    button.append(svg);
    return button;
  }

  function setActive(i, scroll) {
    const rows = list.children;
    if (rows[active]) rows[active].classList.remove('active');
    active = i;
    const row = rows[i];
    if (row && row.dataset && row.dataset.i !== undefined) {
      row.classList.add('active');
      input.setAttribute('aria-activedescendant', row.id);
      if (scroll) { // نمرّر القائمة نفسها فقط (لا الصفحة)
        const top = row.offsetTop, bottom = top + row.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      }
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function render() {
    // بلا كتابة تظهر القائمة كاملة، وعند الكتابة تُصفّى بكل كلمات البحث (دون تشكيل وبتوحيد الألف والياء والتاء)
    const words = typed ? normalizeAr(input.value).split(' ').filter(Boolean) : [];
    shown = items.filter(it => words.every(w => it.key.includes(w)));
    const frag = document.createDocumentFragment();
    shown.forEach((it, i) => {
      const li = document.createElement('li');
      li.id = `${list.id}-${i}`;
      li.dataset.i = i;
      li.setAttribute('role', 'option');
      if (it.value === value) li.setAttribute('aria-selected', 'true');
      if (typeof isFavorite === 'function' && typeof onFavorite === 'function') {
        li.classList.add('has-favorite');
        const label = document.createElement('span');
        label.className = 'combo-option-label';
        label.textContent = it.label;
        li.append(label, makeFavoriteButton(it));
      } else {
        li.textContent = it.label;
      }
      frag.append(li);
    });
    if (!shown.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = typeof emptyText === 'function' ? emptyText() : emptyText;
      frag.append(li);
    }
    list.replaceChildren(frag);
    active = -1;
    const sel = typed ? 0 : shown.findIndex(it => it.value === value);
    setActive(shown.length ? Math.max(0, sel) : -1, true);
  }

  function open() {
    if (isOpen || input.disabled) return;
    isOpen = true;
    typed = false;
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    render();
  }

  function close(restore) {
    if (!isOpen) return;
    isOpen = false;
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    if (restore) input.value = labelOf(value);
  }

  function choose(i) {
    const it = shown[i];
    if (!it) return;
    value = it.value;
    input.value = it.label;
    close(false);
    if (input.blur) input.blur(); // يُخفي لوحة المفاتيح في الهاتف
    if (onSelect) onSelect(it.value);
  }

  input.addEventListener('focus', () => {
    if (skipOpenOnFocus) {
      skipOpenOnFocus = false;
      return;
    }
    open();
    if (input.select) input.select();
  });
  input.addEventListener('click', open);
  input.addEventListener('input', () => {
    if (!isOpen) open();
    typed = true;
    render();
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) return open();
      if (!shown.length) return;
      setActive((active + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length, true);
    } else if (e.key === 'Enter') {
      if (isOpen && active >= 0) { e.preventDefault(); choose(active); }
    } else if (e.key === 'Escape') {
      if (isOpen) { e.preventDefault(); close(true); }
    }
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (!list.contains(document.activeElement)) close(true);
    }, 0);
  });
  list.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !isOpen) return;
    e.preventDefault();
    close(true);
    skipOpenOnFocus = true;
    input.focus();
  });
  list.addEventListener('focusout', e => {
    const next = e.relatedTarget || document.activeElement;
    if (next !== input && !list.contains(next)) close(true);
  });
  list.addEventListener('mousedown', e => e.preventDefault()); // لا نفقد التركيز قبل اختيار العنصر
  list.addEventListener('click', e => {
    const favorite = e.target.closest && e.target.closest('button[data-favorite]');
    if (favorite) {
      e.preventDefault();
      const li = favorite.closest('li[data-i]');
      const it = li && shown[+li.dataset.i];
      if (it) {
        onFavorite(it.value);
        syncFavoriteButton(favorite, it.value);
      }
      return;
    }
    const li = e.target.closest && e.target.closest('li[data-i]');
    if (li) choose(+li.dataset.i);
  });

  return {
    setItems(arr) {
      items = arr.map(it => ({ ...it, key: normalizeAr(it.label) }));
      if (isOpen) render();
      else input.value = labelOf(value);
    },
    setValue(v) { value = v; if (!isOpen) input.value = labelOf(v); },
    setDisabled(b) { input.disabled = b; if (b) close(false); },
    setPlaceholder(t) { input.placeholder = t; }
  };
}
Combobox.normalize = normalizeAr;
