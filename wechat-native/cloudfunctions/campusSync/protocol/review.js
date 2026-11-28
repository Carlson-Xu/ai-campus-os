// Only backup.decode is used by the server. No material or filesystem API is bundled.
exports.signature = () => { throw Error('Decode-only protocol adapter') }
