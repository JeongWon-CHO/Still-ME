const assert = require('node:assert/strict');
const { test } = require('node:test');
const configure = require('../app.config');
const { expo } = require('../app.json');
const { build } = require('../eas.json');

const web = '123-web.apps.googleusercontent.com';
const dev = '123-dev.apps.googleusercontent.com';
const prod = '123-prod.apps.googleusercontent.com';

function render(env) {
  const previous = process.env;
  try {
    process.env = { ...env };
    return configure({ config: structuredClone(expo) });
  } finally {
    process.env = previous;
  }
}

test('fresh checkout, development env pull and development profile use dev IDs', () => {
  for (const env of [
    {},
    { GOOGLE_WEB_CLIENT_ID: web },
    { GOOGLE_WEB_CLIENT_ID: web, GOOGLE_IOS_DEV_CLIENT_ID: dev },
    build.development.env,
  ]) {
    const config = render(env);
    assert.equal(config.ios.bundleIdentifier, 'com.ahinarium.stillme.dev');
    assert.equal(config.android.package, config.ios.bundleIdentifier);
    assert.equal(config.scheme, 'stillme-dev');
    assert.equal(config.name, '겹날 dev');
  }
});

test('production profile keeps the released identity', () => {
  const config = render({
    ...build.production.env,
    GOOGLE_WEB_CLIENT_ID: web,
    GOOGLE_IOS_CLIENT_ID: prod,
  });
  assert.equal(config.ios.bundleIdentifier, 'com.ahinarium.stillme');
  assert.equal(config.android.package, config.ios.bundleIdentifier);
  assert.equal(config.scheme, 'stillme');
  assert.equal(config.name, '겹날');
});

test('reject typos, incomplete native configuration and reused clients', () => {
  assert.throws(() => render({ APP_VARIANT: 'prod' }), /APP_VARIANT/);
  assert.throws(
    () => render({ GOOGLE_IOS_DEV_CLIENT_ID: dev }),
    /GOOGLE_WEB_CLIENT_ID/,
  );
  assert.throws(
    () => render({ APP_VARIANT: 'production', GOOGLE_WEB_CLIENT_ID: web }),
    /GOOGLE_IOS_CLIENT_ID/,
  );
  assert.throws(
    () =>
      render({
        GOOGLE_IOS_DEV_CLIENT_ID: 'invalid',
        GOOGLE_WEB_CLIENT_ID: web,
      }),
    /GOOGLE_IOS_DEV_CLIENT_ID/,
  );
  assert.throws(
    () => render({ GOOGLE_IOS_DEV_CLIENT_ID: web, GOOGLE_WEB_CLIENT_ID: web }),
    /must differ/,
  );
  assert.throws(
    () =>
      render({
        GOOGLE_IOS_DEV_CLIENT_ID: prod,
        GOOGLE_IOS_CLIENT_ID: prod,
        GOOGLE_WEB_CLIENT_ID: web,
      }),
    /separate/,
  );
});
