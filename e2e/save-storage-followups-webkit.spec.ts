import { test } from '@playwright/test';
import { quickSaveMigrationTests } from './save-storage-followups-fixture';

/** SAVE-QUICK-UNCOMPRESSED on WebKit (Safari, every iOS browser: no requestIdleCallback). */
test.use({ browserName: 'webkit' });

quickSaveMigrationTests('webkit');
