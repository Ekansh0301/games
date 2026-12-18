// Entry point: wires storage, audio, game, renderer, input and UI together.

import { loadSave } from './storage.js';
import { AudioEngine } from './audio.js';
import { Game } from './game.js';
import { Renderer } from './renderer.js';
import { Input } from './input.js';
import { UI } from './ui.js';

function boot() {
  const canvas = document.getElementById('scene');
  if (!canvas.getContext) {
    document.body.insertAdjacentHTML('beforeend', '<p class="noscript">This browser does not support canvas.</p>');
    return;
  }

  const save = loadSave();
  const audio = new AudioEngine();
  const game = new Game(save, audio);
  game.goToMenu();

  const renderer = new Renderer(
    canvas,
    document.getElementById('compass-canvas'),
    document.getElementById('compass-viewport'),
    document.getElementById('compass-readout'),
    game
  );
  const ui = new UI(game, audio);
  new Input({
    game, renderer, ui, audio, canvas,
    compassViewport: document.getElementById('compass-viewport')
  });

  // Becoming visible should not count the hidden time as a giant frame.
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = (now - last) / 1000;
    last = now;
    game.update(dt);
    ui.update();
    renderer.frame();
  }
  requestAnimationFrame((t) => { last = t; frame(t); });
}

boot();
