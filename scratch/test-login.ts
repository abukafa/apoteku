async function testLogin() {
  const res = await fetch("http://localhost:3001/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      identifier: "abukafa",
      pin: "456123"
    })
  });
  const data = await res.json();
  console.log("Login response with pin 456123:", data);
}

testLogin();
