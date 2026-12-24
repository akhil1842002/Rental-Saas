import { OtpUsageLog } from '../models/OtpUsageLog.js';

function normalizeIndianDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return digits;
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

async function sendViaTwilio({ to, from, body, channel, cleanPhone, purpose, costPaise }) {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  if (!sid || !token || !from) return null;

  try {
    const auth = Buffer.from(`${sid}:${token}`).toString('base64');
    const params = new URLSearchParams({ To: to, From: from, Body: body });
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const ok = res.ok;
    const errText = ok ? '' : await res.text().catch(() => 'Twilio API error');
    await OtpUsageLog.create({
      phone: cleanPhone,
      channel,
      purpose,
      provider: 'twilio',
      status: ok ? 'sent' : 'failed',
      estimatedCostPaise: ok ? costPaise : 0,
      errorMessage: errText.slice(0, 300),
    });
    return { liveSent: ok, provider: 'twilio' };
  } catch (err) {
    await OtpUsageLog.create({
      phone: cleanPhone,
      channel,
      purpose,
      provider: 'twilio',
      status: 'failed',
      estimatedCostPaise: 0,
      errorMessage: String(err?.message || 'Twilio request failed').slice(0, 300),
    });
    return { liveSent: false, provider: 'twilio' };
  }
}

export async function sendOtpMessage({ phone, otp, channel = 'whatsapp', purpose = 'login' }) {
  const clean10 = normalizeIndianDigits(phone);
  const e164 = clean10.length === 10 ? `91${clean10}` : String(phone || '').replace(/\D/g, '');
  const waCostPaise = Math.max(0, Number(process.env.WHATSAPP_COST_PAISE ?? 15));
  const smsCostPaise = Math.max(0, Number(process.env.SMS_COST_PAISE ?? 25));

  if (channel === 'whatsapp') {
    const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    const waToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
    const waTemplate = process.env.WHATSAPP_OTP_TEMPLATE?.trim() || 'otp_verification';

    if (waPhoneId && waToken) {
      try {
        const res = await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${waToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: e164,
            type: 'template',
            template: {
              name: waTemplate,
              language: { code: 'en' },
              components: [
                { type: 'body', parameters: [{ type: 'text', text: String(otp) }] },
                { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(otp) }] },
              ],
            },
          }),
        });
        const ok = res.ok;
        const errText = ok ? '' : await res.text().catch(() => 'WhatsApp API error');
        await OtpUsageLog.create({
          phone: clean10 || phone,
          channel: 'whatsapp',
          purpose,
          provider: 'meta_whatsapp',
          status: ok ? 'sent' : 'failed',
          estimatedCostPaise: ok ? waCostPaise : 0,
          errorMessage: errText.slice(0, 300),
        });
        return { liveSent: ok, provider: 'meta_whatsapp' };
      } catch (err) {
        await OtpUsageLog.create({
          phone: clean10 || phone,
          channel: 'whatsapp',
          purpose,
          provider: 'meta_whatsapp',
          status: 'failed',
          estimatedCostPaise: 0,
          errorMessage: String(err?.message || 'WhatsApp request failed').slice(0, 300),
        });
        return { liveSent: false, provider: 'meta_whatsapp' };
      }
    }

    const twilioWaFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();
    if (twilioWaFrom) {
      const normalizedFrom = twilioWaFrom.startsWith('whatsapp:') ? twilioWaFrom : `whatsapp:${twilioWaFrom}`;
      const twilioRes = await sendViaTwilio({
        to: `whatsapp:+${e164}`,
        from: normalizedFrom,
        body: `Your RentFlow verification OTP is ${otp}. Valid for 10 minutes.`,
        channel: 'whatsapp',
        cleanPhone: clean10 || phone,
        purpose,
        costPaise: waCostPaise,
      });
      if (twilioRes) return twilioRes;
    }

    await OtpUsageLog.create({
      phone: clean10 || phone,
      channel: 'whatsapp',
      purpose,
      provider: 'demo',
      status: 'sent',
      estimatedCostPaise: waCostPaise,
    });
    return { liveSent: false, provider: 'demo' };
  }

  // SMS Channel: Fast2SMS or MSG91
  const fast2smsKey = process.env.FAST2SMS_API_KEY?.trim();
  if (fast2smsKey && clean10.length === 10) {
    try {
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2smsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'otp',
          variables_values: String(otp),
          numbers: clean10,
        }),
      });
      const ok = res.ok;
      const errText = ok ? '' : await res.text().catch(() => 'Fast2SMS API error');
      await OtpUsageLog.create({
        phone: clean10,
        channel: 'sms',
        purpose,
        provider: 'fast2sms',
        status: ok ? 'sent' : 'failed',
        estimatedCostPaise: ok ? smsCostPaise : 0,
        errorMessage: errText.slice(0, 300),
      });
      return { liveSent: ok, provider: 'fast2sms' };
    } catch (err) {
      await OtpUsageLog.create({
        phone: clean10,
        channel: 'sms',
        purpose,
        provider: 'fast2sms',
        status: 'failed',
        estimatedCostPaise: 0,
        errorMessage: String(err?.message || 'Fast2SMS request failed').slice(0, 300),
      });
      return { liveSent: false, provider: 'fast2sms' };
    }
  }

  const msg91Key = process.env.MSG91_AUTH_KEY?.trim();
  const msg91Template = process.env.MSG91_TEMPLATE_ID?.trim();
  if (msg91Key && msg91Template) {
    try {
      const res = await fetch('https://control.msg91.com/api/v5/otp', {
        method: 'POST',
        headers: {
          authkey: msg91Key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          template_id: msg91Template,
          mobile: e164,
          otp: String(otp),
        }),
      });
      const ok = res.ok;
      const errText = ok ? '' : await res.text().catch(() => 'MSG91 API error');
      await OtpUsageLog.create({
        phone: clean10 || phone,
        channel: 'sms',
        purpose,
        provider: 'msg91',
        status: ok ? 'sent' : 'failed',
        estimatedCostPaise: ok ? smsCostPaise : 0,
        errorMessage: errText.slice(0, 300),
      });
      return { liveSent: ok, provider: 'msg91' };
    } catch (err) {
      await OtpUsageLog.create({
        phone: clean10 || phone,
        channel: 'sms',
        purpose,
        provider: 'msg91',
        status: 'failed',
        estimatedCostPaise: 0,
        errorMessage: String(err?.message || 'MSG91 request failed').slice(0, 300),
      });
      return { liveSent: false, provider: 'msg91' };
    }
  }

  const twilioSmsFrom = process.env.TWILIO_SMS_FROM?.trim();
  if (twilioSmsFrom) {
    const twilioRes = await sendViaTwilio({
      to: `+${e164}`,
      from: twilioSmsFrom,
      body: `Your RentFlow verification OTP is ${otp}. Valid for 10 minutes.`,
      channel: 'sms',
      cleanPhone: clean10 || phone,
      purpose,
      costPaise: smsCostPaise,
    });
    if (twilioRes) return twilioRes;
  }

  await OtpUsageLog.create({
    phone: clean10 || phone,
    channel: 'sms',
    purpose,
    provider: 'demo',
    status: 'sent',
    estimatedCostPaise: smsCostPaise,
  });
  return { liveSent: false, provider: 'demo' };
}

