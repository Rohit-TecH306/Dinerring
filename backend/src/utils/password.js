import argon2 from 'argon2';

//  * Hash a plain-text password using Argon2id.

export async function hashPassword(plainPassword) {
  return argon2.hash(plainPassword, {
    type: argon2.argon2id,
  });
}


//  Vrify a plain-text password against a stored Argon2id hash.


export async function verifyPassword(plainPassword, passwordHash) {
  try {
    return await argon2.verify(passwordHash, plainPassword);
  } catch {
    return false;
  }
}
