import { readFileSync } from 'node:fs';

export const DESIGNS = ['street', 'luxe'];
const templates = Object.fromEntries(DESIGNS.map(n =>
  [n, readFileSync(new URL(`./templates/${n}.html`, import.meta.url), 'utf8')]));

export class ValidationError extends Error {}

const text = (v, label, max, required = false) => {
  const s = String(v ?? '').trim();
  if (required && !s) throw new ValidationError(`${label} is required.`);
  if (s.length > max) throw new ValidationError(`${label} must be ${max} characters or fewer.`);
  return s;
};

const color = v => {
  const s = String(v ?? '').trim();
  if (s && !/^#[0-9a-fA-F]{6}$/.test(s)) throw new ValidationError('Pick a color in #RRGGBB form.');
  return s.toUpperCase();
};
// Raster images only (no SVG, which can carry scripts). The app shrinks uploads before sending them.
const logo = v => {
  const s = String(v ?? '');
  if (s && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s)) throw new ValidationError('The logo must be a PNG, JPG or WebP image.');
  if (s.length > 150000) throw new ValidationError('That logo is too large. Try a smaller image.');
  return s;
};

export function validate(input = {}) {
  const template = String(input.template ?? '');
  if (!DESIGNS.includes(template)) throw new ValidationError('Choose a template.');
  const email = text(input.email, "Peter's email", 120, true);
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) throw new ValidationError("Peter's email is not a valid address.");
  const services = (Array.isArray(input.services) ? input.services : String(input.services ?? '').split('\n'))
    .map(s => String(s).trim()).filter(Boolean);
  if (services.length > 10) throw new ValidationError('List up to ten services.');
  if (services.some(s => s.length > 60)) throw new ValidationError('Each service must be 60 characters or fewer.');
  return {
    template,
    businessName: text(input.businessName, 'Business name', 80, true),
    serviceArea: text(input.serviceArea, 'Service area', 80, true),
    headline: text(input.headline, 'Headline', 120),
    description: text(input.description, 'Description', 500),
    services,
    email,
    color: color(input.color),
    logo: logo(input.logo),
    logoBox: input.logoBox === true || input.logoBox === 'on',
  };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CORE = {
  tint: ['Window tint', /tint/i],
  ppf: ['Paint protection', /paint protection|\bppf\b|clear bra/i],
  ceramic: ['Ceramic coating', /^(?!.*tint).*(ceramic|coating)/i],
  wrap: ['Custom wraps', /wrap/i],
};

// Everything the template shows about the shop. The page script writes it with text nodes, never as HTML.
function shopData(d) {
  const all = !d.services.length;
  const has = Object.fromEntries(Object.entries(CORE).map(([k, [, re]]) => [k, all || d.services.some(s => re.test(s))]));
  const extras = d.services.filter(s => !Object.values(CORE).some(([, re]) => re.test(s)));
  let n = 0;
  const num = Object.fromEntries(Object.keys(CORE).map(k => [k, has[k] ? `0${++n}` : '']));
  const marquee = all ? Object.values(CORE).map(([label]) => label) : d.services;
  const [line1, line2] = d.headline ? [d.headline, '']
    : d.template === 'street' ? ['Built to', 'turn heads.']
    : [has.tint ? 'Tinting' : 'Detailing', 'done right.'];
  return {
    name: d.businessName, area: d.serviceArea, line1, line2,
    logo: d.logo, noLogo: !d.logo, logoBg: d.logoBox ? '#FFFFFF' : 'transparent', logoPad: d.logoBox ? '8px 12px' : '0',
    description: d.description || `${marquee.slice(0, 4).join(', ')} for drivers in ${d.serviceArea}.`,
    strip: marquee.slice(0, 4).join(' · ').toUpperCase(), marquee,
    tint: has.tint, has, num, extras, hasExtras: extras.length > 0,
    mail: `mailto:${encodeURIComponent(d.email).replace('%40', '@')}?subject=${encodeURIComponent(`Website concept for ${d.businessName}`)}`,
  };
}

const ACCENT = { street: '#FF4D16', luxe: '#C9A15A' };

const luminance = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);

// Swap the template's accent for the chosen color, with white text on it when black would be unreadable.
function recolor(html, template, accent) {
  const base = ACCENT[template];
  if (!accent || accent === base) return html;
  const on = luminance(accent) > 0.179 ? '#08090B' : '#FFFFFF';
  return html
    .replaceAll(`background:${base};color:#08090B`, `background:${accent};color:${on}`)
    .replaceAll(`bg: '${base}', fg: '#08090B'`, `bg: '${accent}', fg: '${on}'`)
    .replaceAll("? '#08090B' : '#F5F5F2'", `? '${on}' : '#F5F5F2'`)
    .replaceAll(base, accent);
}

export function render(input) {
  const d = validate(input);
  const shop = JSON.stringify(shopData(d)).replace(/</g, '\\u003c');
  return recolor(templates[d.template], d.template, d.color)
    .replace('/*SHOP*/null', () => shop)
    .replace('__TITLE__', () => esc(`${d.businessName} | ${d.serviceArea} | Website concept`));
}
