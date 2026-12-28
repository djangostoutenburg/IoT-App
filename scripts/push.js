// Zet de gedeelde code klaar voor functions/. Hoort bij npm run firebase:push.
import { cpSync, rmSync } from 'node:fs';
rmSync('functions/shared', { recursive: true, force: true }); cpSync('shared', 'functions/shared', { recursive: true });
