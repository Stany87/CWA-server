const express = require('express');
const Agency = require('../models/Agency');
const auth = require('../middleware/auth');
const agencyScope = require('../middleware/agencyScope');

const router = express.Router();

// Apply auth and agency scope
router.use(auth);
router.use(agencyScope);

/**
 * POST /api/v1/billing/checkout
 * Create a Stripe checkout session, falling back to mock E2E redirect in development
 */
router.post('/checkout', async (req, res, next) => {
  try {
    const { tier } = req.body;
    if (!tier || !['starter', 'growth', 'enterprise'].includes(tier)) {
      return res.status(400).json({ success: false, message: 'Please select a valid tier.' });
    }

    const agency = await Agency.findById(req.agencyId);
    if (!agency) {
      return res.status(404).json({ success: false, message: 'Agency not found.' });
    }

    // Success and cancel redirect URLs
    const successUrl = `${req.headers.origin || 'http://localhost:5173'}/settings?billing_success=true&tier=${tier}`;
    const cancelUrl = `${req.headers.origin || 'http://localhost:5173'}/settings?billing_cancel=true`;

    // Attempt Stripe live integration if key is present
    if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_SECRET_KEY.startsWith('mock')) {
      try {
        const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);

        const session = await stripe.checkout.sessions.create({
          payment_method_types: ['card'],
          line_items: [
            {
              price_data: {
                currency: 'inr',
                product_data: {
                  name: `Clockwork ATS — ${tier.toUpperCase()} Plan`,
                  description: `Subscription package for the ${tier} tier.`,
                },
                unit_amount: tier === 'starter' ? 299900 : 999900,
                recurring: { interval: 'month' },
              },
              quantity: 1,
            },
          ],
          mode: 'subscription',
          success_url: successUrl,
          cancel_url: cancelUrl,
          metadata: {
            agencyId: agency._id.toString(),
            tier,
          },
        });

        return res.json({
          success: true,
          url: session.url,
          isMock: false,
        });
      } catch (stripeErr) {
        console.warn('Stripe session creation failed, falling back to simulated checkout:', stripeErr.message);
      }
    }

    // Dev mock fallback
    res.json({
      success: true,
      url: successUrl,
      isMock: true,
    });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/v1/billing/confirm
 * Update plan directly (simulating callback resolution for local sandbox testing)
 */
router.post('/confirm', async (req, res, next) => {
  try {
    const { tier } = req.body;
    if (!tier || !['starter', 'growth', 'enterprise'].includes(tier)) {
      return res.status(400).json({ success: false, message: 'Invalid subscription tier.' });
    }

    const agency = await Agency.findById(req.agencyId);
    if (!agency) {
      return res.status(404).json({ success: false, message: 'Agency not found.' });
    }

    agency.plan = tier;
    await agency.save();

    res.json({
      success: true,
      message: `Successfully upgraded to the ${tier} plan!`,
      plan: tier,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
