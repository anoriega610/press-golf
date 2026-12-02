import { appHtml } from './app.mjs';
import { JSDOM } from 'jsdom'; import fs from 'fs'; import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const html = appHtml(), errs = [], wait = ms => new Promise(r => setTimeout(r, ms));
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://s.test/#privacy', beforeParse(w) {
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fetch = async () => ({ ok: true, json: async () => ({ courses: [] }) }); w.matchMedia = () => ({ matches: false }); w.scrollTo = () => {};
  w.addEventListener('error', e => errs.push(e.message)); } });
const w = dom.window, d = w.document; await wait(200);
console.log('privacy:', d.querySelector('.legal h1')?.textContent, '| sections:', d.querySelectorAll('.legal h2').length);
w.location.hash = '#terms'; await wait(80);
console.log('terms:', d.querySelector('.legal h1')?.textContent, '| sections:', d.querySelectorAll('.legal h2').length);
console.log('ERRORS:', errs); process.exit(0);
