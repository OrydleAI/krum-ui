import bcrypt from 'bcrypt'

const SALT_ROUNDS = 12

/**
 * Hash a password using bcrypt with pepper
 */
export async function hashPassword(password: string): Promise<string> {
  // Add pepper from environment for additional security
  const pepper = process.env.PASSWORD_PEPPER || ''
  const passwordWithPepper = password + pepper
  
  return bcrypt.hash(passwordWithPepper, SALT_ROUNDS)
}

/**
 * Verify a password against its hash
 */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const pepper = process.env.PASSWORD_PEPPER || ''
  const passwordWithPepper = password + pepper
  
  return bcrypt.compare(passwordWithPepper, hash)
}

/**
 * Validate password strength
 */
export function validatePassword(password: string): { isValid: boolean; errors: string[] } {
  const errors: string[] = []
  
  if (password.length < 10) {
    errors.push('Password must be at least 10 characters long')
  }
  
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter')
  }
  
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter')
  }
  
  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number')
  }
  
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
    errors.push('Password must contain at least one special character')
  }
  
  return {
    isValid: errors.length === 0,
    errors
  }
}
