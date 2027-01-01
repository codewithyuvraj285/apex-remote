// Level settings shared by single and 2 player modes.
export const LEVELS = {
  highway: { name: 'Level 1: Highway', speed: 1, grip: 1, bump: 0, fog: [0x8a5a5c, 90, 390], exposure: 1.12 },
  night: { name: 'Level 2: Night rush', speed: 1.12, grip: .9, bump: 0, fog: [0x0b1026, 50, 260], exposure: .7 },
  offroad: { name: 'Level 3: Off-road', speed: .78, grip: .5, bump: .35, fog: [0xc3c4b2, 90, 360], exposure: 1.0, dirt: true, open: true, hills: 2.6, limit: 46 }
};
let id = 'highway';
try { const saved = localStorage.getItem('apex-level'); if (LEVELS[saved]) id = saved; } catch {}
export const level = () => LEVELS[id];
const host = document.querySelector('#start-screen, #lobby');
if (host) {
  const picker = document.createElement('select');
  picker.setAttribute('aria-label', 'Level');
  picker.style.cssText = 'position:absolute;left:50%;transform:translateX(-50%);bottom:0.75rem;z-index:20;padding:0.625rem 1rem;font:700 1rem sans-serif;color:#fff;background:#101827;border:2px solid #ff3045;border-radius:0.5rem;pointer-events:auto';
  for (const [key, l] of Object.entries(LEVELS)) picker.add(new Option(l.name, key, false, key === id));
  picker.onchange = () => { id = picker.value; try { localStorage.setItem('apex-level', id); } catch {} dispatchEvent(new Event('levelchange')); };
  host.append(picker);
}
