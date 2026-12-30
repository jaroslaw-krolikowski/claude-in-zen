// Films real work of the tool and turns it into a GIF (macOS only, needs swift).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VIEW = { width: 960, height: 552 };

export class Film {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ciz-film-'));
  frames = [];
  constructor(zen, { task, back, tabs }) { Object.assign(this, { zen, task, back, tabs }); }

  // Runs steps with the camera on and returns what the tool reported. index: which of the drawn tabs is in front.
  async shoot(tab, index, steps, options = {}) {
    let last;
    const stop = this.zen.film(tab, (png, at) => {
      if (last?.equals(png)) return;
      last = png;
      const file = path.join(this.dir, `${this.frames.length}.png`);
      fs.writeFileSync(file, png);
      this.frames.push({ at, png: file, tab: index });
    }, VIEW);
    try {
      const r = await this.zen.do(tab, steps, { after: 'none', ...options });
      if (r.failed) throw new Error(r.text);
      return r.text;
    } finally { await stop(); }
  }

  save(out, answer, width = 760) {
    const frames = [];
    for (const [i, f] of this.frames.entries()) {
      const next = this.frames[i + 1], ms = Math.min(900, (next?.at ?? f.at + 100) - f.at), prev = frames.at(-1);
      // About seven pictures a second are enough, and keep the file small.
      if (prev && prev.ms < 140 && prev.tab === f.tab) Object.assign(prev, { png: f.png, ms: prev.ms + ms });
      else frames.push({ png: f.png, tab: f.tab, ms });
    }
    frames.push({ ...frames.at(-1), ms: 3200, answer });
    const file = path.join(this.dir, 'scene.json');
    fs.writeFileSync(file, JSON.stringify({ task: this.task, back: this.back, tabs: this.tabs, frames }));
    execFileSync('swift', [path.join(import.meta.dirname, 'gif.swift'), out, String(width), file], { stdio: 'inherit' });
    fs.rmSync(this.dir, { recursive: true });
    return `${path.basename(out)}: ${frames.length} frames, ${Math.round(frames.reduce((a, f) => a + f.ms, 0) / 1000)} s, ${Math.round(fs.statSync(out).size / 1024)} KB | ${answer}`;
  }
}
