/**
 * generator.js
 * Produces random Customer records using a lightweight approach
 * (no external faker dependency required — pure built-in randomness).
 */

const FIRST_NAMES = [
  'Alice', 'Bob', 'Carol', 'David', 'Eva', 'Frank', 'Grace', 'Henry',
  'Isla', 'Jack', 'Karen', 'Liam', 'Mia', 'Noah', 'Olivia', 'Paul',
  'Quinn', 'Rachel', 'Sam', 'Tina', 'Uma', 'Victor', 'Wendy', 'Xena',
  'Yusuf', 'Zoe',
];

const LAST_NAMES = [
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller',
  'Davis', 'Martinez', 'Wilson', 'Anderson', 'Taylor', 'Thomas', 'Jackson',
  'White', 'Harris', 'Martin', 'Thompson', 'Young', 'Allen', 'King',
  'Wright', 'Scott', 'Green', 'Baker', 'Nelson',
];

const DOMAINS = [
  'gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com',
  'proton.me', 'example.com', 'mail.com',
];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

let counter = 1;

/**
 * Generate a single random Customer object.
 * @returns {{ id: string, name: string, email: string }}
 */
export function generateCustomer() {
  const first = pick(FIRST_NAMES);
  const last  = pick(LAST_NAMES);
  const domain = pick(DOMAINS);
  const suffix = Math.floor(Math.random() * 900) + 100; // 100–999

  return {
    id:    String(counter++),
    name:  `${first} ${last}`,
    email: `${first.toLowerCase()}.${last.toLowerCase()}${suffix}@${domain}`,
  };
}
