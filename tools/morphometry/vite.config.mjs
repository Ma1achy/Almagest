// The app's own build with its dust march handed over to the capture guard (tools/gpu-safe/hook.mjs).
import {defineConfig, mergeConfig} from 'vite';
import app from '../../vite.config.ts';
import {handMarch} from '../gpu-safe/hook.mjs';

export default defineConfig(async env => mergeConfig(typeof app === 'function' ? await app(env) : app, {plugins: [handMarch()]}));
