const {createHash} = require('node:crypto');
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');

const fixture = name => join(__dirname, 'fixtures', name);
const name = 'roundtrip.webm';
const created = new Map();
const button = (root, label) => root.getByRole('button', {name: label, exact: true});
const link = (root, label) => root.getByRole('link', {name: label, exact: true});

async function checkMedia(page, assert, mode) {
  const reel = page.locator('.ku-video:visible');
  await reel.waitFor();
  const slot = await reel.getAttribute('data-ku-slot');
  const key = new URL(page.url()).origin + '/' + slot;
  const player = reel.locator('video');
  const picture = page.locator('.ku-profile img');
  const editor = page.locator('.ku-dialog');
  const confirm = page.locator('#confirm');
  const source = el => el.evaluate(node => node.src);
  const record = created.get(key);
  const upload = async (root, label, filename, camera = false) => {
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), button(root, label).click()]);
    if (camera) assert.equal(await picker.element().getAttribute('capture'), 'user');
    await picker.setFiles(fixture(filename));
  };

  async function checkPicture(side) {
    await editor.waitFor({state: 'hidden'});
    await picture.waitFor();
    await picture.evaluate(img => img.decode());
    assert(await picture.evaluate((img, n) => img.naturalWidth === n && img.naturalHeight === n, side));
    const bounds = await picture.boundingBox();
    assert(bounds && Math.abs(bounds.width - 80) < 2 && Math.abs(bounds.height - 80) < 2);
    return source(picture);
  }

  async function checkVideo() {
    await player.waitFor();
    const data = await readFile(fixture(name));
    const info = await reel.locator('.ku-title p').textContent();
    assert(info.includes(name) && info.includes((data.length / 1024).toFixed(1) + ' KB'));
    return source(player);
  }

  if (mode === 'add') {
    assert(!record && await player.count() === 0 && await picture.count() === 0, 'Media slots must start empty');
    await button(page, 'Add your profile picture').waitFor();
    const added = {};
    created.set(key, added);
    await upload(reel, 'Upload video', name);
    added.video = await checkVideo();
    await button(page, 'Add your profile picture').click();
    await upload(editor, 'Take a picture', 'roundtrip.png', true);
    added.photo = await checkPicture(80);
    const first = added.photo;
    await button(page, 'Change profile picture').click();
    await upload(editor, 'Upload a picture', 'roundtrip-change.png');
    added.photo = await checkPicture(96);
    assert(added.photo !== first);
    return {...added};
  }

  assert(record, 'Run the media checks on the same site and reel used for the test upload');
  if (mode === 'read') {
    assert(await checkVideo() === record.video);
    assert(await checkPicture(96) === record.photo);
    await player.scrollIntoViewIfNeeded();
    await player.click();
    await page.waitForFunction(() => {
      const video = document.querySelector('.ku-video video');
      return video?.videoWidth === 112 && video.currentTime > 0 && !video.error;
    });
    await player.evaluate(v => v.pause());

    const [popup] = await Promise.all([
      page.context().waitForEvent('page'), link(reel, 'Open').click(),
    ]);
    try {
      await popup.waitForURL(record.video, {waitUntil: 'domcontentloaded'});
      await popup.waitForFunction(() => document.querySelector('video')?.videoHeight === 192);
    } finally {
      await popup.close();
    }
    const [download] = await Promise.all([page.waitForEvent('download'), link(reel, 'Download').click()]);
    try {
      assert.equal(download.suggestedFilename(), name);
      const received = createHash('sha256');
      for await (const chunk of await download.createReadStream()) received.update(chunk);
      const expected = createHash('sha256').update(await readFile(fixture(name))).digest('hex');
      assert.equal(received.digest('hex'), expected);
    } finally {
      await download.delete();
    }
    return {...record};
  }

  assert.equal(mode, 'remove');
  if (await player.count()) {
    assert(record.video && await source(player) === record.video, 'Unexpected video, stopping removal');
    await button(reel, 'Remove video').click();
    await button(confirm, 'Remove video').click();
    await button(reel, 'Upload video').waitFor();
  }
  if (await picture.count()) {
    assert(record.photo && await source(picture) === record.photo, 'Unexpected picture, stopping removal');
    await button(page, 'Change profile picture').click();
    await button(editor, 'Remove picture').click();
    await button(confirm, 'Remove picture').click();
    await button(page, 'Add your profile picture').waitFor();
  }
  assert.equal(await player.count(), 0);
  assert.equal(await picture.count(), 0);
  for (const url of [record.video, record.photo].filter(Boolean)) {
    assert.equal((await page.request.get(url)).status(), 404);
  }
  created.delete(key);
}

module.exports = {checkMedia};
