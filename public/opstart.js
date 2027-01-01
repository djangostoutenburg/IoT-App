// De iPhone toont bij het openen eerst een plaatje met het logo in het midden van het hele scherm. De pagina zelf begint pas onder de statusbalk.
// Zonder deze correctie zakt het logo dan een stukje. Zo blijft het op precies dezelfde plek staan.
(() => {
  const zet = () => { const b = document.querySelector('.boot'); if (!b) return removeEventListener('resize', zet); const s = navigator.standalone === true && innerHeight > innerWidth ? screen.height - innerHeight : 0; b.style.setProperty('--op', (s > 0 && s < 140 ? -s / 2 : 0) + 'px'); };
  zet(); addEventListener('resize', zet);
})();
