import 'server-only';

import type {
  NotificationEmailPayload,
} from './notification-email-provider';

const CATEGORY_LABELS = {
  project: 'Project Update',
  editorial: 'Editorial Update',
  production: 'Production Update',
  distribution: 'Distribution Update',
  contract: 'Contract and Agreement',
  invoice: 'Invoice Notification',
  payment: 'Payment Notification',
  staff: 'Staff Notification',
  support: 'Support Update',
  marketing: 'Marketing Campaign Update',
} as const;

export type EmailNotificationCategory =
  keyof typeof CATEGORY_LABELS;

export type NotificationTemplateInput = {
  recipientEmail: string;
  recipientName?: string | null;
  category: EmailNotificationCategory;
  title: string;
  message: string;
  priority?: 'normal' | 'high' | 'urgent' | 'low';
  actionUrl?: string | null;
};

const BRAND = {
  name: 'Legavora',
  company: 'Legavora Global Services Ltd',
  registration: 'RC 10009828',
  tagline: 'Publishing, Marketing & Author Growth',
  sender: 'Legavora <notifications@legavora.com>',
  replyTo: 'hello@legavora.com',
  website: 'https://legavora.com',
  logoPath: '/legavora-logo.png',
  navy: '#10233e',
  gold: '#c6a56a',
  background: '#f1f3f6',
  text: '#344054',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanSingleLine(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .trim();
}

function getApplicationOrigin(): string {
  const configured =
    process.env.LEGAVORA_APP_URL?.trim();

  if (!configured) {
    throw new Error(
      'Legavora application URL is not configured'
    );
  }

  const url = new URL(configured);

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'Invalid Legavora application URL'
    );
  }

  return url.origin;
}

function getSafeActionUrl(
  origin: string,
  actionUrl?: string | null
): string {
  const fallback =
    `${origin}/dashboard/notifications`;

  if (
    !actionUrl ||
    !actionUrl.startsWith('/') ||
    actionUrl.startsWith('//') ||
    /[\\\u0000-\u001f\u007f]/.test(actionUrl)
  ) {
    return fallback;
  }

  try {
    const resolved = new URL(actionUrl, origin);

    if (resolved.origin !== origin) {
      return fallback;
    }

    return resolved.toString();
  } catch {
    return fallback;
  }
}

export function buildNotificationEmail(
  input: NotificationTemplateInput
): NotificationEmailPayload {
  const origin = getApplicationOrigin();

  const recipientEmail =
    input.recipientEmail.trim();

  if (
    recipientEmail.length > 254 ||
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(
      recipientEmail
    )
  ) {
    throw new Error(
      'Invalid notification recipient email'
    );
  }

  if (
    !Object.prototype.hasOwnProperty.call(
      CATEGORY_LABELS,
      input.category
    )
  ) {
    throw new Error(
      'Unsupported email notification category'
    );
  }

  const title = cleanSingleLine(
    input.title
  ).slice(0, 180);

  const message = input.message.trim();

  if (
    !title ||
    !message ||
    message.length > 10000
  ) {
    throw new Error(
      'Invalid notification email content'
    );
  }

  const recipientName = cleanSingleLine(
    input.recipientName || 'there'
  ).slice(0, 120) || 'there';

  const categoryLabel =
    CATEGORY_LABELS[input.category];

  const actionUrl = getSafeActionUrl(
    origin,
    input.actionUrl
  );

  const preferencesUrl =
    `${origin}/dashboard/notifications?tab=preferences`;

  const logoUrl =
    new URL(BRAND.logoPath, origin).toString();

  const year = new Date().getUTCFullYear();

  const priorityNotice =
    input.priority === 'high' ||
    input.priority === 'urgent'
      ? 'Important update'
      : '';

  const safeTitle = escapeHtml(title);
  const safeName = escapeHtml(recipientName);

  const safeMessage = escapeHtml(message)
    .replace(/\r\n|\r|\n/g, '<br>');

  const safeActionUrl = escapeHtml(actionUrl);

  const safePreferencesUrl =
    escapeHtml(preferencesUrl);

  const safeCategory =
    escapeHtml(categoryLabel);

  const safeLogoUrl = escapeHtml(logoUrl);
  const safeCompany = escapeHtml(BRAND.company);
  const safeWebsite = escapeHtml(BRAND.website);

  const subject = `${title} | Legavora`;

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  >
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">

  <title>${safeTitle}</title>

  <style>
    @media only screen and (max-width:480px) {
      .outer-padding {
        padding:12px 8px !important;
      }

      .letterhead {
        padding:14px 16px !important;
      }

      .company-logo {
        width:120px !important;
        max-width:120px !important;
      }

      .logo-cell {
        width:120px !important;
      }

      .contact-cell {
        font-size:10px !important;
        padding-left:10px !important;
      }

      .email-content {
        padding:24px 20px !important;
      }

      .email-title {
        font-size:21px !important;
      }

      .email-footer {
        padding:18px 16px !important;
      }
    }
  </style>
</head>

<body style="
  margin:0;
  padding:0;
  background:${BRAND.background};
  font-family:Arial,Helvetica,sans-serif;
  color:${BRAND.text};
  -webkit-text-size-adjust:100%;
">

<table
  role="presentation"
  width="100%"
  cellspacing="0"
  cellpadding="0"
  border="0"
  bgcolor="${BRAND.background}"
>
<tr>
<td
  class="outer-padding"
  align="center"
  style="padding:20px 12px;"
>

<table
  role="presentation"
  width="100%"
  cellspacing="0"
  cellpadding="0"
  border="0"
  bgcolor="#ffffff"
  style="
    max-width:600px;
    background:#ffffff;
    border:1px solid #e4e7ec;
    border-radius:6px;
    overflow:hidden;
  "
>

<!-- Compact corporate letterhead -->

<tr>
<td
  bgcolor="${BRAND.navy}"
  height="4"
  style="font-size:0;line-height:0;"
>&nbsp;</td>
</tr>

<tr>
<td
  class="letterhead"
  bgcolor="#ffffff"
  style="padding:16px 24px;"
>

<table
  role="presentation"
  width="100%"
  cellspacing="0"
  cellpadding="0"
  border="0"
>
<tr>

<td
  class="logo-cell"
  width="150"
  align="left"
  valign="middle"
  style="width:150px;"
>

  <a
    href="${safeWebsite}"
    style="text-decoration:none;"
  >
    <img
      class="company-logo"
      src="${safeLogoUrl}"
      alt="${safeCompany}"
      width="150"
      border="0"
      style="
        display:block;
        width:150px;
        max-width:100%;
        height:auto;
        color:${BRAND.navy};
        font-size:12px;
        font-weight:bold;
      "
    >
  </a>

</td>

<td
  class="contact-cell"
  align="right"
  valign="middle"
  style="
    padding-left:16px;
    font-size:11px;
    line-height:1.8;
    color:#667085;
    overflow-wrap:anywhere;
  "
>

  <a
    href="mailto:${BRAND.replyTo}"
    style="
      color:${BRAND.navy};
      text-decoration:none;
    "
  >
    ${BRAND.replyTo}
  </a>

  <br>

  <a
    href="${safeWebsite}"
    style="
      color:${BRAND.navy};
      text-decoration:none;
    "
  >
    www.legavora.com
  </a>

</td>

</tr>
</table>

</td>
</tr>

<tr>
<td
  bgcolor="${BRAND.gold}"
  height="3"
  style="font-size:0;line-height:0;"
>&nbsp;</td>
</tr>

<!-- Notification content -->

<tr>
<td
  class="email-content"
  bgcolor="#ffffff"
  style="padding:28px 30px;"
>

  <div style="
    font-size:11px;
    font-weight:bold;
    letter-spacing:1px;
    text-transform:uppercase;
    color:#80652f;
    margin-bottom:12px;
  ">
    ${safeCategory}
  </div>

  ${
    priorityNotice
      ? `
      <div style="
        color:#92400e;
        background:#fffbeb;
        border:1px solid #fde68a;
        border-radius:4px;
        padding:10px 12px;
        font-size:12px;
        margin-bottom:16px;
      ">
        Important update
      </div>
      `
      : ''
  }

  <h1
    class="email-title"
    style="
      font-size:23px;
      line-height:1.4;
      color:${BRAND.navy};
      margin:0 0 20px;
    "
  >
    ${safeTitle}
  </h1>

  <p style="
    font-size:14px;
    line-height:1.75;
    margin:0 0 16px;
  ">
    Hello ${safeName},
  </p>

  <p style="
    font-size:14px;
    line-height:1.75;
    margin:0 0 20px;
    overflow-wrap:anywhere;
  ">
    ${safeMessage}
  </p>

  <table
    role="presentation"
    width="100%"
    cellspacing="0"
    cellpadding="0"
    border="0"
    bgcolor="#f8f9fb"
    style="
      border:1px solid #e4e7ec;
      border-left:3px solid ${BRAND.gold};
      border-radius:4px;
      margin-bottom:20px;
    "
  >
    <tr>
      <td style="padding:12px 14px;">

        <div style="
          font-size:13px;
          font-weight:bold;
          color:${BRAND.navy};
          margin-bottom:5px;
        ">
          Your Legavora workspace
        </div>

        <div style="
          font-size:12px;
          line-height:1.7;
          color:#475467;
        ">
          Sign in securely to review your latest
          updates and any required next steps.
        </div>

      </td>
    </tr>
  </table>

  <table
    role="presentation"
    cellspacing="0"
    cellpadding="0"
    border="0"
    style="margin:0 0 24px;"
  >
    <tr>
      <td
        bgcolor="${BRAND.navy}"
        style="border-radius:5px;"
      >
        <a
          href="${safeActionUrl}"
          style="
            display:inline-block;
            padding:13px 22px;
            color:#ffffff;
            font-size:13px;
            font-weight:bold;
            text-decoration:none;
          "
        >
          View Your Update
        </a>
      </td>
    </tr>
  </table>

  <p style="
    font-size:14px;
    line-height:1.7;
    margin:0;
  ">
    Kind regards,<br>

    <strong style="color:${BRAND.navy};">
      The Legavora Team
    </strong>

  </p>

</td>
</tr>

<!-- Compact corporate footer -->

<tr>
<td
  bgcolor="${BRAND.gold}"
  height="2"
  style="font-size:0;line-height:0;"
>&nbsp;</td>
</tr>

<tr>
<td
  class="email-footer"
  align="center"
  bgcolor="#f8f9fb"
  style="
    padding:20px 24px;
    font-size:11px;
    line-height:1.7;
    color:#667085;
  "
>

  <strong style="
    color:${BRAND.navy};
    font-size:12px;
  ">
    ${safeCompany}
  </strong>

  <br>

  Registered Company &middot; ${BRAND.registration}

  <p style="margin:10px 0;">

    <a
      href="mailto:${BRAND.replyTo}"
      style="color:${BRAND.navy};"
    >
      ${BRAND.replyTo}
    </a>

    &nbsp;&middot;&nbsp;

    <a
      href="${safeWebsite}"
      style="color:${BRAND.navy};"
    >
      legavora.com
    </a>

  </p>

  <p style="margin:10px 0;">
    This is an automated notification relating
    to your Legavora account or services.
  </p>

  <a
    href="${safePreferencesUrl}"
    style="
      color:${BRAND.navy};
      text-decoration:underline;
    "
  >
    Manage Email Preferences
  </a>

  <p style="margin:10px 0 0;">
    &copy; ${year} ${safeCompany}.
    All rights reserved.
  </p>

</td>
</tr>

<tr>
<td
  bgcolor="${BRAND.navy}"
  height="4"
  style="font-size:0;line-height:0;"
>&nbsp;</td>
</tr>

</table>
</td>
</tr>
</table>

</body>
</html>
`.trim();

  const text = [
    BRAND.company.toUpperCase(),
    BRAND.tagline,
    BRAND.replyTo,
    BRAND.website,
    '',
    categoryLabel,
    priorityNotice,
    '',
    title,
    '',
    `Hello ${recipientName},`,
    '',
    message,
    '',
    'Sign in securely to review your update:',
    actionUrl,
    '',
    'Kind regards,',
    'The Legavora Team',
    '',
    BRAND.company,
    `Registered Company | ${BRAND.registration}`,
    BRAND.replyTo,
    BRAND.website,
    '',
    'Manage your email preferences:',
    preferencesUrl,
    '',
    `© ${year} ${BRAND.company}.`,
    'All rights reserved.',
  ].join('\n');

  return {
    from: BRAND.sender,
    to: [recipientEmail],
    subject,
    html,
    text,
    reply_to: BRAND.replyTo,
  };
}
