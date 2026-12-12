const form = document.querySelector('#project-form');
const submitButton = document.querySelector('#submit-button');
const messageBox = document.querySelector('#form-message');
const successCard = document.querySelector('#success-card');
const description = document.querySelector('#description');
const descriptionCount = document.querySelector('#description-count');
const themeToggle = document.querySelector('#theme-toggle');
const savedTheme = localStorage.getItem('theme');
const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
const initialTheme = savedTheme || (prefersDark ? 'dark' : 'light');

document.documentElement.dataset.theme = initialTheme;
themeToggle.textContent = initialTheme === 'dark' ? '☀' : '☾';
themeToggle.setAttribute('aria-pressed', String(initialTheme === 'dark'));
themeToggle.setAttribute('aria-label', initialTheme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن');
themeToggle.addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = nextTheme;
  localStorage.setItem('theme', nextTheme);
  themeToggle.textContent = nextTheme === 'dark' ? '☀' : '☾';
  themeToggle.setAttribute('aria-pressed', String(nextTheme === 'dark'));
  themeToggle.setAttribute('aria-label', nextTheme === 'dark' ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن');
});

document.querySelector('#year').textContent = new Date().getFullYear();

description.addEventListener('input', () => {
  descriptionCount.textContent = description.value.length;
});

function setFieldError(name, message) {
  const input = form.elements.namedItem(name);
  const error = document.querySelector(`[data-error-for="${name}"]`);
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
  error.textContent = message;
}

function validateForm() {
  const values = new FormData(form);
  const errors = {};
  const fullName = values.get('fullName').trim();
  const email = values.get('email').trim();
  const phone = values.get('phone').trim();
  const phoneDigits = phone.replace(/\D/g, '');
  const title = values.get('projectTitle').trim();
  const details = values.get('description').trim();

  if (fullName.length < 2) errors.fullName = 'يرجى إدخال الاسم الكامل.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'يرجى إدخال بريد إلكتروني صحيح.';
  if (!/^[+()\d\s.-]+$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
    errors.phone = 'يرجى إدخال رقم هاتف صحيح.';
  }
  if (!values.get('projectType')) errors.projectType = 'يرجى اختيار نوع المشروع.';
  if (title.length < 2) errors.projectTitle = 'يرجى إدخال اسم المشروع.';
  if (details.length < 20) errors.description = 'يرجى كتابة 20 حرفاً على الأقل عن فكرتك.';

  for (const name of ['fullName', 'email', 'phone', 'projectType', 'projectTitle', 'description']) {
    setFieldError(name, errors[name] || '');
  }
  return Object.keys(errors).length === 0;
}

form.addEventListener('input', (event) => {
  if (event.target.name) setFieldError(event.target.name, '');
});
form.addEventListener('change', (event) => {
  if (event.target.name) setFieldError(event.target.name, '');
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  messageBox.hidden = true;
  successCard.hidden = true;
  if (!validateForm()) {
    form.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }

  submitButton.disabled = true;
  submitButton.classList.add('is-loading');
  try {
    const payload = Object.fromEntries(new FormData(form).entries());
    const response = await fetch('/api/submit-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'تعذر إرسال الطلب.');

    form.hidden = true;
    document.querySelector('#success-message').textContent = result.message;
    document.querySelector('#request-reference').textContent = result.requestId;
    successCard.hidden = false;
    successCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch (error) {
    messageBox.textContent = error.message || 'تعذر الاتصال بالخادم. تحقق من اتصالك وحاول مجدداً.';
    messageBox.hidden = false;
    messageBox.focus();
  } finally {
    submitButton.disabled = false;
    submitButton.classList.remove('is-loading');
  }
});
