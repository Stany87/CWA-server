const express = require('express');
const Agency = require('../models/Agency');
const User = require('../models/User');
const Invitation = require('../models/Invitation');
const crypto = require('crypto');
const relevanceService = require('../services/relevanceService');
const auth = require('../middleware/auth');
const agencyScope = require('../middleware/agencyScope');

const router = express.Router();

// Apply auth & agency scoping middleware
router.use(auth);
router.use(agencyScope);

/**
 * Helper to mask API Key
 */
function maskApiKey(key) {
  if (!key) return '';
  if (key.length <= 8) return '••••••••';
  return `••••••••${key.slice(-4)}`;
}

/**
 * GET /api/v1/agency/settings
 * Retrieves agency settings (masked)
 */
router.get('/settings', async (req, res, next) => {
  try {
    const agency = await Agency.findById(req.agencyId).lean();
    if (!agency) {
      return res.status(404).json({ success: false, message: 'Agency not found.' });
    }

    // Prepare settings for client
    const responseSettings = {
      sheetsId: agency.settings?.sheetsId || '',
      autoScreening: agency.settings?.autoScreening ?? true,
      connectedGmail: agency.settings?.connectedGmail || '',
      riyaAgentId: agency.settings?.riyaAgentId || '',
      riyaProjectId: agency.settings?.riyaProjectId || '',
      riyaRegionCode: agency.settings?.riyaRegionCode || '',
      riyaApiKey: maskApiKey(agency.settings?.riyaApiKey),
      hasRiyaApiKey: !!agency.settings?.riyaApiKey,
      notifyOnShortlist: agency.settings?.notifyOnShortlist ?? false,
      slackWebhookUrl: agency.settings?.slackWebhookUrl || '',
      plan: agency.plan || 'starter',
      stripeCustomerId: agency.stripeCustomerId || '',
      stripeSubscriptionId: agency.stripeSubscriptionId || '',
    };

    res.json({
      success: true,
      data: responseSettings,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/agency/settings
 * Updates agency settings
 */
router.put('/settings', async (req, res, next) => {
  try {
    const agency = await Agency.findById(req.agencyId);
    if (!agency) {
      return res.status(404).json({ success: false, message: 'Agency not found.' });
    }

    const {
      sheetsId,
      autoScreening,
      connectedGmail,
      riyaAgentId,
      riyaProjectId,
      riyaRegionCode,
      riyaApiKey,
      notifyOnShortlist,
      slackWebhookUrl,
    } = req.body;

    // Initialize settings if empty
    if (!agency.settings) {
      agency.settings = {};
    }

    // Standard updates
    if (sheetsId !== undefined) agency.settings.sheetsId = sheetsId;
    if (autoScreening !== undefined) agency.settings.autoScreening = autoScreening;
    if (connectedGmail !== undefined) agency.settings.connectedGmail = connectedGmail;
    if (riyaAgentId !== undefined) agency.settings.riyaAgentId = riyaAgentId;
    if (riyaProjectId !== undefined) agency.settings.riyaProjectId = riyaProjectId;
    if (riyaRegionCode !== undefined) agency.settings.riyaRegionCode = riyaRegionCode;
    if (notifyOnShortlist !== undefined) agency.settings.notifyOnShortlist = notifyOnShortlist;
    if (slackWebhookUrl !== undefined) agency.settings.slackWebhookUrl = slackWebhookUrl;

    // API Key update logic (do not overwrite if sent as masked)
    if (riyaApiKey !== undefined && riyaApiKey.trim() !== '') {
      const isMasked = riyaApiKey.includes('••') || riyaApiKey.includes('••');
      if (!isMasked) {
        agency.settings.riyaApiKey = riyaApiKey.trim();
      }
    } else if (riyaApiKey === '') {
      agency.settings.riyaApiKey = '';
    }

    await agency.save();

    // Return updated settings (masked)
    const responseSettings = {
      sheetsId: agency.settings.sheetsId || '',
      autoScreening: agency.settings.autoScreening,
      connectedGmail: agency.settings.connectedGmail || '',
      riyaAgentId: agency.settings.riyaAgentId || '',
      riyaProjectId: agency.settings.riyaProjectId || '',
      riyaRegionCode: agency.settings.riyaRegionCode || '',
      riyaApiKey: maskApiKey(agency.settings.riyaApiKey),
      hasRiyaApiKey: !!agency.settings.riyaApiKey,
      notifyOnShortlist: agency.settings.notifyOnShortlist,
      slackWebhookUrl: agency.settings.slackWebhookUrl || '',
      plan: agency.plan || 'starter',
      stripeCustomerId: agency.stripeCustomerId || '',
      stripeSubscriptionId: agency.stripeSubscriptionId || '',
    };

    res.json({
      success: true,
      message: 'Settings updated successfully.',
      data: responseSettings,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/agency/settings/test-relevance
 * Test connection to Relevance AI agent trigger
 */
router.post('/settings/test-relevance', async (req, res, next) => {
  try {
    const { riyaAgentId, riyaApiKey, riyaProjectId, riyaRegionCode } = req.body;

    let finalApiKey = riyaApiKey;

    // If key is masked, retrieve from DB
    const isMasked = riyaApiKey?.includes('••') || riyaApiKey?.includes('••');
    if (isMasked || !riyaApiKey) {
      const agency = await Agency.findById(req.agencyId);
      if (agency && agency.settings?.riyaApiKey) {
        finalApiKey = agency.settings.riyaApiKey;
      }
    }

    if (!riyaAgentId || !finalApiKey || !riyaProjectId || !riyaRegionCode) {
      return res.status(400).json({
        success: false,
        message: 'Agent ID, API Key, Project ID, and Region Code are all required to test connection.',
      });
    }

    try {
      await relevanceService.testConnection(
        riyaAgentId,
        finalApiKey,
        riyaProjectId,
        riyaRegionCode
      );
      res.json({
        success: true,
        message: 'Successfully connected to Relevance AI agent!',
      });
    } catch (err) {
      res.status(400).json({
        success: false,
        message: `Connection test failed: ${err.message}`,
      });
    }
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/agency/members
 * Retrieve all team members in the agency
 */
router.get('/members', async (req, res, next) => {
  try {
    const members = await User.find({ agencyId: req.agencyId })
      .select('name email role createdAt')
      .sort({ createdAt: 1 });
    
    res.json({
      success: true,
      data: members
    });
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/v1/agency/members/:id
 * Update a team member's role (Admin only)
 */
router.put('/members/:id', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only administrators can modify team roles.' });
    }

    const { role } = req.body;
    if (!role || !['admin', 'recruiter', 'viewer'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Please provide a valid role.' });
    }

    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'You cannot change your own role.' });
    }

    const member = await User.findOne({ _id: req.params.id, agencyId: req.agencyId });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Team member not found.' });
    }

    member.role = role;
    await member.save();

    res.json({
      success: true,
      message: `Updated role for ${member.name} to ${role}.`,
      data: member.toJSON()
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/v1/agency/members/:id
 * Remove a team member (Admin only)
 */
router.delete('/members/:id', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only administrators can remove team members.' });
    }

    if (req.params.id === req.user._id.toString()) {
      return res.status(400).json({ success: false, message: 'You cannot remove yourself from the agency.' });
    }

    const member = await User.findOneAndDelete({ _id: req.params.id, agencyId: req.agencyId });
    if (!member) {
      return res.status(404).json({ success: false, message: 'Team member not found.' });
    }

    res.json({
      success: true,
      message: `Removed ${member.name} from the agency.`
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/agency/invites
 * Invite a new member (Admin only)
 */
router.post('/invites', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only administrators can invite new members.' });
    }

    const { email, role } = req.body;
    if (!email || !role || !['admin', 'recruiter', 'viewer'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Please provide email and role.' });
    }

    const normalizedEmail = email.toLowerCase().trim();

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ success: false, message: 'User with this email is already registered.' });
    }

    const existingInvite = await Invitation.findOne({
      email: normalizedEmail,
      agencyId: req.agencyId,
      status: 'pending',
      expiresAt: { $gt: new Date() }
    });

    if (existingInvite) {
      return res.status(400).json({
        success: false,
        message: 'A pending invitation has already been sent to this email.',
        data: existingInvite
      });
    }

    const token = crypto.randomBytes(32).toString('hex');

    const invitation = await Invitation.create({
      email: normalizedEmail,
      role,
      agencyId: req.agencyId,
      invitedBy: req.user._id,
      token,
    });

    res.status(201).json({
      success: true,
      message: `Invitation created for ${normalizedEmail}.`,
      data: {
        ...invitation.toJSON(),
        inviteUrl: `${req.headers.origin || 'http://localhost:5173'}/accept-invite?token=${token}`
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/v1/agency/invites
 * Retrieve pending invitations
 */
router.get('/invites', async (req, res, next) => {
  try {
    const invites = await Invitation.find({ agencyId: req.agencyId })
      .populate('invitedBy', 'name')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: invites
    });
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/v1/agency/invites/:id
 * Revoke an invitation (Admin only)
 */
router.delete('/invites/:id', async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ success: false, message: 'Only administrators can revoke invitations.' });
    }

    const invite = await Invitation.findOne({ _id: req.params.id, agencyId: req.agencyId });
    if (!invite) {
      return res.status(404).json({ success: false, message: 'Invitation not found.' });
    }

    invite.status = 'revoked';
    await invite.save();

    res.json({
      success: true,
      message: 'Invitation revoked successfully.'
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
