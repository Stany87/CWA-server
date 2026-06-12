const Agency = require('../models/Agency');

/**
 * Sends a notification message to an agency's Slack webhook channel if configured.
 * Supports standard Slack text or Block Kit structure payloads.
 * 
 * @param {string} agencyId - Agency ID mapping to retrieve settings
 * @param {object} messageBody - Slack payload (e.g. { text: "..." } or Block Kit)
 */
async function sendSlackAlert(agencyId, messageBody) {
  try {
    const agency = await Agency.findById(agencyId).lean();
    const webhookUrl = agency?.settings?.slackWebhookUrl;

    if (!webhookUrl || !webhookUrl.trim().startsWith('http')) {
      return; // Skip silently if webhook is not connected
    }

    const payload = typeof messageBody === 'string' ? { text: messageBody } : messageBody;

    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      console.warn(`Slack Webhook returned error (${response.status}): ${text}`);
    }
  } catch (error) {
    console.error('Error dispatching Slack Webhook notification:', error.message);
  }
}

module.exports = {
  sendSlackAlert,
};
