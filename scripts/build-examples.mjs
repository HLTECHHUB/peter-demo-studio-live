import { writeFileSync } from 'node:fs';
import { render, DESIGNS } from '../render.mjs';
for (const template of DESIGNS) writeFileSync(new URL(`../examples/${template}.html`, import.meta.url), render({
  template, businessName: 'Example Shine Co. (fictitious)', serviceArea: 'Sampletown', headline: '', description: '',
  services: 'Exterior detail\nInterior detail\nPaint correction\nCeramic coating\nWindow tint', email: 'peter@example.com',
}));
