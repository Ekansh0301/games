// three.js r128 is loaded as a classic <script> (../shared/vendor/three.min.js) before the
// module graph runs. Re-export the global so every module can `import { THREE } from './three.js'`.
if (!window.THREE) throw new Error('three.js failed to load (../shared/vendor/three.min.js)');
export const THREE = window.THREE;
