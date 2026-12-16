const BASE = 'http://localhost:4000';

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: 'john', password: 'password123' }),
  });
  const data = await res.json();
  console.log('Login response keys:', Object.keys(data));
  return data.token || data.accessToken;
}

(async () => {
  const token = await login();
  console.log('Token length:', token?.length);
  console.log('Token prefix:', token?.slice(0, 30));

  const q = 'What are the symptoms of diabetes?';
  console.log(`\nQ: ${q}`);
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/ai/assistant/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({ question: q }),
  });
  const data = await res.json();
  console.log(`Status: ${res.status} in ${Date.now() - t0}ms`);
  if (data.reply) {
    console.log(`Reply: ${data.reply}`);
  } else {
    console.log('Full response:', JSON.stringify(data, null, 2));
  }
})();
