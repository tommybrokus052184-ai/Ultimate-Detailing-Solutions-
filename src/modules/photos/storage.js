const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

async function storeProcessedJpeg(data, storageRoot) {
  const storageName = `${crypto.randomUUID()}.jpg`;
  const sha256 = crypto.createHash('sha256').update(data).digest('hex');
  await fs.mkdir(storageRoot, { recursive: true, mode: 0o700 });
  const filePath = path.join(storageRoot, storageName);
  await fs.writeFile(filePath, data, { flag: 'wx', mode: 0o600 });
  return { storageName, sha256, filePath, byteSize: data.length };
}

module.exports = { storeProcessedJpeg };
