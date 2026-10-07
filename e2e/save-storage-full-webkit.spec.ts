import { test } from '@playwright/test';
import { migrationTests } from './save-storage-fixture';

/** SAVE-STORAGE-FULL on WebKit (Safari, every iOS browser): 5 MB where UTF-16 bodies cost 2 bytes per char. */
test.use({ browserName: 'webkit' });

migrationTests('webkit');
