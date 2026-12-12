"""Outgoing email (SMTP, e.g. Gmail with an app password).

Used for account invites and password reset codes. Settings: SMTP_HOST, SMTP_PORT,
SMTP_USERNAME, SMTP_PASSWORD, SMTP_FROM_EMAIL, SMTP_FROM_NAME. Without a username and password
email is off: in development the codes are then shown on screen instead, in production not at all.
"""

from __future__ import annotations

import logging
import smtplib
import ssl
import threading
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from html import escape

import certifi

from app.core.config import settings

log = logging.getLogger(__name__)

BRAND = "#6B1E2E"
ACCENT = "#C0392B"


def email_enabled() -> bool:
    return bool(settings.SMTP_USERNAME and settings.SMTP_PASSWORD)


def codes_on_screen() -> bool:
    """Show invite/reset codes in the app instead of emailing them: only in development, and only
    while email is not set up. Never in production, where that would let anyone reset a password."""
    return not email_enabled() and settings.APP_ENV.lower() != "production"


def send_email(
    to: str,
    subject: str,
    text: str,
    html: str | None = None,
    *,
    cc: list[str] | None = None,
    reply_to: str | None = None,
    attachments: list[tuple[str, bytes, str]] | None = None,
) -> bool:
    """Send one email. Returns False (and logs why) instead of raising, so a mail problem never
    breaks the action that triggered it. `attachments` are (filename, bytes, mime type)."""
    if not email_enabled():
        log.info("Email is not set up; not sending %r to %s", subject, to)
        return False
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((settings.SMTP_FROM_NAME, settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME))
    message["To"] = to
    cc = [address for address in (cc or []) if address and address.lower() != to.lower()]
    if cc:
        message["Cc"] = ", ".join(cc)
    if reply_to:
        message["Reply-To"] = reply_to
    message["Message-ID"] = make_msgid(domain=(settings.SMTP_FROM_EMAIL or settings.SMTP_USERNAME).split("@")[-1])
    message.set_content(text)
    if html:
        message.add_alternative(html, subtype="html")
    for filename, content, mime in attachments or []:
        maintype, _, subtype = mime.partition("/")
        message.add_attachment(content, maintype=maintype, subtype=subtype or "octet-stream", filename=filename)
    try:
        with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as smtp:
            # certifi's CA list: python.org builds on macOS ship without one.
            smtp.starttls(context=ssl.create_default_context(cafile=certifi.where()))
            smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
            smtp.send_message(message)
        log.info("Sent %r to %s", subject, to)
        return True
    except (smtplib.SMTPException, OSError) as exc:
        log.warning("Could not send %r to %s: %s", subject, to, exc)
        return False


def send_email_in_background(to: str, subject: str, text: str, html: str | None = None) -> None:
    threading.Thread(target=send_email, args=(to, subject, text, html), daemon=True).start()


# ---------------------------------------------------------------------------
# templates


def _layout(heading: str, body_html: str) -> str:
    return f"""<!doctype html>
<html><body style="margin:0;background:#F8F4EC;font-family:Georgia,'Times New Roman',serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px">
        <tr><td style="background:{BRAND};border-radius:16px 16px 0 0;padding:18px 24px">
          <span style="color:#E8A820;font-size:22px;font-weight:bold">IBC</span>
          <span style="color:#f3e8e8;font-size:13px;margin-left:8px">Indian Biryani Company</span>
        </td></tr>
        <tr><td style="padding:24px">
          <h1 style="margin:0 0 12px;font-size:20px;color:#111827">{escape(heading)}</h1>
          {body_html}
        </td></tr>
      </table>
      <p style="font-size:12px;color:#6b7280;margin-top:16px">This email was sent by the IBC operations app.</p>
    </td></tr>
  </table>
</body></html>"""


def _code_block(code: str) -> str:
    return (
        f'<p style="font-size:28px;letter-spacing:8px;font-weight:bold;font-family:monospace;'
        f'background:#F8F4EC;border-radius:12px;padding:12px;text-align:center;margin:16px 0">{escape(code)}</p>'
    )


def _button(url: str, label: str) -> str:
    return (
        f'<p style="margin:20px 0"><a href="{escape(url, quote=True)}" style="background:{ACCENT};color:#ffffff;'
        f'text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:10px;display:inline-block">'
        f"{escape(label)}</a></p>"
    )


def send_invite_email(*, to: str, full_name: str, role_label: str, invited_by: str, link: str, otp: str, hours: int) -> bool:
    subject = "You're invited to the IBC operations app"
    text = (
        f"Hi {full_name},\n\n"
        f"{invited_by} invited you to the IBC operations app as {role_label}.\n\n"
        f"1. Open this link: {link}\n"
        f"2. Enter this code: {otp}\n"
        f"3. Choose your password.\n\n"
        f"The invite works for {hours} hours. If you did not expect it, you can ignore this email.\n"
    )
    html = _layout(
        "You're invited to IBC",
        f"<p>Hi {escape(full_name)},</p>"
        f"<p>{escape(invited_by)} invited you to the IBC operations app as <strong>{escape(role_label)}</strong>.</p>"
        f"{_button(link, 'Accept invite')}"
        f"<p>When it asks for a code, enter:</p>{_code_block(otp)}"
        f'<p style="font-size:14px;color:#4b5563">The invite works for {hours} hours. '
        f"If you did not expect it, you can ignore this email.</p>",
    )
    return send_email(to, subject, text, html)


def send_password_reset_email(*, to: str, full_name: str, otp: str, link: str, minutes: int) -> None:
    """Sent in the background so the forgot-password answer takes the same time whether or not
    the account exists."""
    subject = "Your IBC password reset code"
    text = (
        f"Hi {full_name},\n\n"
        f"Your code to reset your IBC password is {otp}\n\n"
        f"Enter it on the Forgot password page, or open: {link}\n\n"
        f"It works for {minutes} minutes. If you did not ask for this, ignore this email; "
        f"your password stays the same.\n"
    )
    html = _layout(
        "Reset your password",
        f"<p>Hi {escape(full_name)},</p>"
        f"<p>Your code to reset your IBC password:</p>{_code_block(otp)}"
        f"{_button(link, 'Reset password')}"
        f'<p style="font-size:14px;color:#4b5563">It works for {minutes} minutes. If you did not ask for this, '
        f"ignore this email; your password stays the same.</p>",
    )
    send_email_in_background(to, subject, text, html)


def send_purchase_order_email(
    *,
    to: str,
    vendor_name: str,
    po_number: str,
    branch_name: str,
    branch_address: str | None,
    manager_name: str,
    manager_email: str | None,
    manager_phone: str | None,
    lines: list[tuple[str, str, int]],
    pdf: bytes,
) -> bool:
    """A branch's purchase order to its vendor, PDF attached. The branch manager gets a copy, and
    replies go to them. No prices: our prices are only estimates, the vendor's invoice sets them."""
    branch_label = branch_name if branch_name.upper().startswith("IBC") else f"IBC {branch_name}"
    subject = f"Purchase Order {po_number} from {branch_label}"
    contact = ", ".join(part for part in (manager_name, manager_phone, manager_email) if part)
    line_text = "\n".join(f"- {qty} x {name} ({pack})" for name, pack, qty in lines)
    text = (
        f"Hello {vendor_name},\n\n"
        f"Please find our purchase order {po_number} attached.\n\n"
        f"{line_text}\n\n"
        f"Deliver to: {branch_label}{', ' + branch_address if branch_address else ''}\n"
        f"Contact: {contact}\n\n"
        f"Please reply to this email to confirm the order and the delivery date.\n\n"
        f"Thank you,\n{branch_label}\n"
    )
    rows = "".join(
        f'<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">{escape(name)}'
        f'<br><span style="color:#6b7280;font-size:12px">{escape(pack)}</span></td>'
        f'<td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right;font-weight:bold">{qty}</td></tr>'
        for name, pack, qty in lines
    )
    html = _layout(
        f"Purchase Order {po_number}",
        f"<p>Hello {escape(vendor_name)},</p>"
        f"<p>Please find our purchase order attached (PDF).</p>"
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;margin:12px 0">'
        f'<tr><th style="text-align:left;padding:6px 8px;color:#6b7280;font-size:12px">Item</th>'
        f'<th style="text-align:right;padding:6px 8px;color:#6b7280;font-size:12px">Packs</th></tr>{rows}</table>'
        f"<p><strong>Deliver to:</strong> {escape(branch_label)}"
        f"{'<br>' + escape(branch_address) if branch_address else ''}</p>"
        f"<p><strong>Contact:</strong> {escape(contact)}</p>"
        f'<p style="font-size:14px;color:#4b5563">Please reply to this email to confirm the order and the delivery date.</p>',
    )
    return send_email(
        to,
        subject,
        text,
        html,
        cc=[manager_email] if manager_email else None,
        reply_to=manager_email,
        attachments=[(f"{po_number}.pdf", pdf, "application/pdf")],
    )
