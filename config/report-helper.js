export function formatTestMeta(fileName) {
  const lower = fileName.toLowerCase();
  let category = 'General';
  if (/login|otp|auth|signup/.test(lower)) category = 'Authentication';
  else if (/service|request|order|booking/.test(lower)) category = 'Service / Order';
  else if (/profile|account|settings/.test(lower)) category = 'Profile';
  else if (/search|location|filter/.test(lower)) category = 'Search & Navigation';
  else if (/payment|checkout|wallet/.test(lower)) category = 'Payments';
  else if (/logout/.test(lower)) category = 'Logout';

  const cleanName = fileName
    .replace(/\.txt$/i, '')
    .replace(/^(\d+)-/, '$1 - ')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return { category, cleanName };
}
