import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';

// Supabase needs secure randomness and SHA-256 to create the PKCE challenge on native.
if (!globalThis.crypto) {
  Object.defineProperty(globalThis, 'crypto', {
    value: {},
    configurable: true,
  });
}
if (!globalThis.crypto.getRandomValues) {
  Object.defineProperty(globalThis.crypto, 'getRandomValues', {
    value: getRandomValues,
  });
}
if (!globalThis.crypto.subtle) {
  Object.defineProperty(globalThis.crypto, 'subtle', {
    value: {
      digest(algorithm: AlgorithmIdentifier, data: BufferSource) {
        const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
        if (name !== 'SHA-256') {
          return Promise.reject(new Error('Unsupported PKCE digest algorithm'));
        }
        return digest(CryptoDigestAlgorithm.SHA256, data);
      },
    },
  });
}
