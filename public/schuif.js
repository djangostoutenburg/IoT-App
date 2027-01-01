// Een kaartje onderaan het scherm dat je met je duim naar beneden schuift. Eerst blijft de naam staan, nog een keer naar beneden sluit het.
/** vak: het vaste vak om het kaartje heen. dicht(): helemaal weg. Geeft { laag(aan, direct), bij() }; bij() na opnieuw tekenen. */
export function schuifbaar(vak, dicht) {
  let laag = false, t = null, sleepte = false;
  const kaart = () => vak.firstElementChild;
  /** Hoe ver het kaartje zakt: tot alleen de greep en de naam nog te zien zijn. */
  const diep = () => { const k = kaart(), l = [...k?.querySelectorAll('h2,.tstand') ?? []]; return l.length ? Math.max(0, k.offsetHeight - (Math.max(...l.map(e => e.getBoundingClientRect().bottom)) - k.getBoundingClientRect().top) - 14) : 0; };
  const zet = (y, direct) => { vak.style.transition = direct ? 'none' : ''; vak.style.transform = y ? `translateY(${y}px)` : ''; };
  const bij = direct => {
    const k = kaart(); if (!k) { laag = false; t = null; } if (t?.sleept) return; /* er komt iets nieuws binnen tijdens het schuiven */ vak.classList.toggle('laag', laag); zet(laag ? diep() : 0, direct);
    const g = k?.querySelector('.tgreep'); g?.setAttribute('aria-expanded', !laag); g?.setAttribute('aria-label', laag ? 'Kaartje omhoog schuiven' : 'Kaartje omlaag schuiven');
  };
  const zetLaag = (aan, direct) => { laag = aan; bij(direct); };
  const los = e => {
    if (!t || e.pointerId !== t.id) return; const { dy, v, sleept } = t; t = null; if (!sleept) return;
    sleepte = true; setTimeout(() => { sleepte = false; }, 60); // het loslaten is geen tik op een knop
    if (e.type === 'pointercancel') return bij(); const neer = v > .35 || (v > -.35 && dy > 40), op = v < -.35 || (v < .35 && dy < -40);
    if (laag && neer && dy > 0) { dicht(); return bij(true); } zetLaag(laag ? !op : neer);
  };
  vak.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button || !kaart() || e.target.closest('.dicht')) return; const l = e.target.closest('.maailijst ul'); if (l && l.scrollHeight > l.clientHeight + 1) return; // die lijst schuift zelf
    sleepte = false; t = { id: e.pointerId, y: e.clientY, x: e.clientX, van: laag ? diep() : 0, dy: 0, v: 0, ly: e.clientY, lt: e.timeStamp };
  });
  vak.addEventListener('pointermove', e => {
    if (!t || e.pointerId !== t.id) return; const dy = e.clientY - t.y;
    if (!t.sleept) { if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(e.clientX - t.x)) return; t.sleept = true; vak.setPointerCapture(e.pointerId); vak.classList.remove('laag'); }
    const dt = e.timeStamp - t.lt; if (dt > 0) { t.v = t.v * .4 + (e.clientY - t.ly) / dt * .6; t.ly = e.clientY; t.lt = e.timeStamp; }
    t.dy = dy; const y = t.van + dy; zet(Math.max(0, Math.round(y)), true); // hoger dan open kan niet
  });
  vak.addEventListener('pointerup', los); vak.addEventListener('pointercancel', los);
  vak.addEventListener('click', e => {
    if (sleepte) { e.stopPropagation(); e.preventDefault(); return; }
    if (e.target.closest('.tgreep') || (laag && !e.target.closest('.dicht'))) { e.stopPropagation(); zetLaag(!laag); }
  }, true);
  return { laag: zetLaag, bij };
}
