import { spawnSync } from 'node:child_process';
import path from 'node:path';

const testFiles = [
  'src/test/auth.unit.test.ts',
  'src/test/test-database.unit.test.ts',
  'src/test/feedback-rules.unit.test.ts',
  'src/test/report-metrics.unit.test.ts',
  'src/test/report-order-record.unit.test.ts',
  'src/test/reconciliation.unit.test.ts',
  'src/test/report-csv.unit.test.ts',
  'src/test/rider-order-summary.unit.test.ts',
  'src/test/rider-account-details.api.test.ts',
  'src/test/rider-account-rules.api.test.ts',
  'src/test/order-contract.unit.test.ts',
  'src/test/catalogue-contract.unit.test.ts',
  'src/test/fee-contract.unit.test.ts',
  'src/test/payment-contract.unit.test.ts',
  'src/test/notification-contract.unit.test.ts',
  'src/test/order-adapters.unit.test.ts',
  'src/test/catalogue.api.test.ts',
  'src/test/catalogue-images.api.test.ts',
  'src/test/realtime.unit.test.ts',
  'src/test/orders.api.test.ts',
  'src/test/fees.api.test.ts',
  'src/test/cod-payment-and-adapters.test.ts',
  'src/test/cod-collection-and-corrections.api.test.ts',
  'src/test/admin-orders.api.test.ts',
  'src/test/admin-access.api.test.ts',
  'src/test/operations-journey.api.test.ts',
  'src/test/reports.api.test.ts',
  'src/test/feedback.api.test.ts',
  'src/test/sar3-profile-browsing.api.test.ts',
  'src/test/sar4-checkout-handoff.api.test.ts',
  'src/test/sar5-auth-boundaries.api.test.ts',
];

const tsxCli = path.resolve(process.cwd(), 'node_modules/tsx/dist/cli.mjs');
const testEnv = {
  ...process.env,
  NODE_ENV: 'test',
  MONGODB_URI:
    process.env.MONGODB_TEST_URI
    ?? `mongodb://127.0.0.1:27017/unideliver_test_${process.pid}`,
};

const result = spawnSync(process.execPath, [tsxCli, '--test', ...testFiles], {
  stdio: 'inherit',
  env: testEnv,
});
if (result.error) {
  console.error('Could not start the backend test runner:', result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);