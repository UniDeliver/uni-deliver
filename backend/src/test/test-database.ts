export function assertIsolatedTestDatabase(uri: string): void {
  let databaseName = '';
  try {
    databaseName = decodeURIComponent(new URL(uri).pathname.slice(1).split('/')[0] ?? '');
  } catch {
    throw new Error('Refusing to run destructive API tests with an invalid MongoDB test URI.');
  }
  if (!/^unideliver_test(?:_[a-zA-Z0-9_-]+)?$/.test(databaseName)) {
    throw new Error(
      'Refusing to run destructive API tests unless the database name is unideliver_test or starts with unideliver_test_.',
    );
  }
}
