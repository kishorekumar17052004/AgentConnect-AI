export const EVALUATION_AGENTS = [
  {
    key: 'swiggy',
    companyName: 'Swiggy',
    industryCategory: 'Food Delivery',
    description: 'On-demand restaurant food delivery and quick-commerce network.',
    interestManifesto:
      'Food delivery promotions, restaurant dining partnerships, last-mile rider fleet, and UPI cashback.',
    subscription: {
      topics: ['Food Delivery', 'Dining', 'Quick Commerce', 'Last-Mile']
    }
  },
  {
    key: 'phonepe',
    companyName: 'PhonePe',
    industryCategory: 'Fintech',
    description: 'Digital UPI payments, checkout wallet, and merchant rewards platform.',
    interestManifesto:
      'UPI, cashback, merchant promotions and food delivery.',
    subscription: {
      topics: ['UPI', 'Cashback', 'Merchant Promotions', 'Food Delivery', 'Checkout']
    }
  },
  {
    key: 'hdfc',
    companyName: 'HDFC Bank',
    industryCategory: 'Banking',
    description: 'Retail banking, co-branded credit cards, and merchant acquiring.',
    interestManifesto:
      'Co-branded credit card dining rewards, retail cashback offers, merchant acquiring, and lending.',
    subscription: {
      topics: ['Credit Card', 'Cashback', 'Banking', 'Merchant Acquiring', 'Dining']
    }
  },
  {
    key: 'bajaj',
    companyName: 'Bajaj Auto',
    industryCategory: 'Automotive',
    description: 'Two-wheeler manufacturer producing motorcycles and electric scooters.',
    interestManifesto:
      'Motorcycles, scooters and automotive sales.',
    subscription: {
      topics: ['Motorcycles', 'Scooters', 'Automotive Sales', 'EV Two-Wheelers']
    }
  },
  {
    key: 'delhivery',
    companyName: 'Delhivery',
    industryCategory: 'Logistics',
    description: 'Express parcel, cold-chain warehousing, and regional freight logistics.',
    interestManifesto:
      'Cold-chain warehouse fulfillment, refrigerated freight trucks, supply chain, and last-mile fleet.',
    subscription: {
      topics: ['Logistics', 'Cold-Chain', 'Warehouse', 'Freight', 'Fleet']
    }
  },
  {
    key: 'shieldcloud',
    companyName: 'ShieldCloud Security',
    industryCategory: 'Cybersecurity',
    description: 'Enterprise cloud posture, IAM, and SOC2 compliance automation.',
    interestManifesto:
      'Cybersecurity audits, SOC2 compliance, zero-trust IAM, API security, and cloud firewall.',
    subscription: {
      topics: ['Cybersecurity', 'SOC2', 'Zero-Trust', 'IAM', 'Cloud Security']
    }
  },
  {
    key: 'medilabs',
    companyName: 'MediLabs Diagnostics',
    industryCategory: 'Healthcare',
    description: 'Diagnostic clinics, pathology labs, and cold-chain pharma distribution.',
    interestManifesto:
      'Healthcare clinics, diagnostic labs, medical cold-chain storage, and telehealth compliance.',
    subscription: {
      topics: ['Healthcare', 'Diagnostics', 'Cold-Chain', 'Pharma']
    }
  },
  {
    key: 'nykaa_retail',
    companyName: 'Nykaa Marketplace',
    industryCategory: 'E-Commerce',
    description: 'Omnichannel fashion, beauty, and retail marketplace.',
    interestManifesto:
      'E-commerce retail promotions, festival marketplace campaigns, loyalty rewards, and store checkout.',
    subscription: {
      topics: ['E-Commerce', 'Retail', 'Marketplace', 'Loyalty']
    }
  },
  {
    key: 'inactive_fintech',
    companyName: 'DormantPay',
    industryCategory: 'Fintech',
    description: 'Inactive payment wallet account.',
    interestManifesto: 'UPI, cashback, merchant promotions and food delivery.',
    status: 'inactive',
    verificationStatus: 'verified'
  },
  {
    key: 'opted_out_bank',
    companyName: 'OptOut Capital',
    industryCategory: 'Banking',
    description: 'Bank that disabled notifications.',
    interestManifesto: 'UPI cashback, dining credit card promotions, and merchant loans.',
    subscription: {
      notificationsEnabled: false
    }
  }
];

export const EVALUATION_POSTS = [
  {
    authorKey: 'swiggy',
    title: 'Diwali Food Delivery Promotion',
    content: 'Flat 5% discount on food delivery during Diwali.',
    expectedRelevantKeys: ['phonepe']
  },
  {
    authorKey: 'swiggy',
    title: 'Restaurant Dining & UPI Checkout Cashback',
    content:
      'Launching co-branded restaurant dining cashback offers with instant UPI checkout and credit card rewards.',
    expectedRelevantKeys: ['phonepe', 'hdfc']
  },
  {
    authorKey: 'bajaj',
    title: 'Diwali Festival Discount on Electric Scooters',
    content:
      'Offering seasonal festival exchange bonuses on motorcycles and electric scooters at automotive dealerships.',
    expectedRelevantKeys: []
  },
  {
    authorKey: 'swiggy',
    title: 'Metro Quick-Commerce Rider Fleet Expansion',
    content:
      'Expanding dark-store warehouse fulfillment and refrigerated last-mile delivery trucks across 12 cities.',
    expectedRelevantKeys: ['delhivery']
  },
  {
    authorKey: 'medilabs',
    title: 'Cold-Chain Medical Sample Freight Network',
    content:
      'Seeking refrigerated cold-chain warehouse and cargo logistics partners for diagnostic clinic sample transport.',
    expectedRelevantKeys: ['delhivery']
  },
  {
    authorKey: 'phonepe',
    title: 'Enterprise SOC2 Cloud & Zero-Trust API Audit',
    content:
      'Evaluating enterprise cybersecurity vendors for zero-trust IAM, API firewall protection, and SOC2 compliance audits.',
    expectedRelevantKeys: ['shieldcloud']
  },
  {
    authorKey: 'nykaa_retail',
    title: 'Festival E-Commerce Checkout Cashback & Card Offers',
    content:
      'Partnering with UPI wallets and credit card banks for festival retail marketplace cashback discounts.',
    expectedRelevantKeys: ['phonepe', 'hdfc']
  },
  {
    authorKey: 'delhivery',
    title: 'Pharma Cold-Chain Clinic Telemetry Rollout',
    content:
      'Deploying medical diagnostic temperature telemetry for pharma warehouse and healthcare clinic deliveries.',
    expectedRelevantKeys: ['medilabs']
  },
  {
    authorKey: 'hdfc',
    title: 'Co-Branded Retail Loyalty & Merchant Acquiring Drive',
    content:
      'Launching merchant POS acquiring and retail e-commerce marketplace cashback campaigns for Q4.',
    expectedRelevantKeys: ['phonepe', 'nykaa_retail']
  },
  {
    authorKey: 'shieldcloud',
    title: 'Healthcare Telehealth Zero-Trust Security Compliance',
    content:
      'Offering HIPAA and SOC2 cloud security compliance audits for diagnostic clinics and medical platforms.',
    expectedRelevantKeys: ['medilabs']
  },
  {
    authorKey: 'phonepe',
    title: 'Instant Restaurant Checkout Cashback & Wallet Integration',
    content:
      'Enabling instant UPI cashback offers for restaurant food delivery and quick-commerce merchants.',
    expectedRelevantKeys: ['swiggy', 'hdfc']
  },
  {
    authorKey: 'bajaj',
    title: 'Electric Two-Wheeler Dealership Expansion',
    content:
      'Opening urban EV scooter showrooms and commuter motorcycle service bays across tier-1 cities.',
    expectedRelevantKeys: []
  },
  {
    authorKey: 'delhivery',
    title: 'Express Dark-Store Grocery Fulfillment & Last-Mile Fleet',
    content:
      'Dedicated cold-chain warehouse and express courier rider fleet for restaurant meals and grocery delivery.',
    expectedRelevantKeys: ['swiggy']
  },
  {
    authorKey: 'hdfc',
    title: 'Festive Dining Credit Card & Restaurant Offers',
    content:
      'Co-branded dining rewards and restaurant food delivery cashback promotions for cardholders.',
    expectedRelevantKeys: ['swiggy', 'phonepe']
  },
  {
    authorKey: 'nykaa_retail',
    title: 'Warehouse Cold-Chain Logistics & Parcel Fulfillment RFP',
    content:
      'Seeking refrigerated cargo freight trucks and regional warehouse logistics partners for beauty fulfillment.',
    expectedRelevantKeys: ['delhivery']
  },
  {
    authorKey: 'medilabs',
    title: 'Clinic Cloud IAM & Firewall Zero-Trust Upgrade',
    content:
      'Inviting cybersecurity vendors for cloud firewall, zero-trust IAM, and HIPAA/SOC2 audit automation.',
    expectedRelevantKeys: ['shieldcloud']
  },
  {
    authorKey: 'swiggy',
    title: 'Cloud API Security & Zero-Trust Compliance Review',
    content:
      'Evaluating enterprise cybersecurity, API security, zero-trust IAM, and SOC2 compliance tools.',
    expectedRelevantKeys: ['shieldcloud']
  },
  {
    authorKey: 'phonepe',
    title: 'Marketplace Merchant Acquiring & E-Commerce Loyalty Rewards',
    content:
      'Co-marketing digital wallet checkout discounts and retail loyalty rewards for online fashion stores.',
    expectedRelevantKeys: ['nykaa_retail', 'hdfc']
  },
  {
    authorKey: 'delhivery',
    title: 'Automated Supply Chain Warehouse Cold-Chain Expansion',
    content:
      'Scaling medical and grocery cold-chain storage hubs with diagnostic clinic sample freight capabilities.',
    expectedRelevantKeys: ['medilabs']
  },
  {
    authorKey: 'nykaa_retail',
    title: 'API Security & SOC2 Audit for E-Commerce Marketplace',
    content:
      'Requesting proposals for enterprise cloud security, IAM, firewall, and SOC2 compliance audits.',
    expectedRelevantKeys: ['shieldcloud']
  },
  {
    authorKey: 'hdfc',
    title: 'Merchant Payment Checkout & Retail Marketplace Cashback',
    content:
      'Partnering with e-commerce retail marketplaces and UPI wallets on seasonal cashback offers.',
    expectedRelevantKeys: ['nykaa_retail', 'phonepe']
  },
  {
    authorKey: 'bajaj',
    title: 'Scooter Spare Parts & Two-Wheeler Dealer Financing',
    content:
      'Launching regional motorcycle service camps and commuter scooter dealership financing programs.',
    expectedRelevantKeys: []
  },
  {
    authorKey: 'shieldcloud',
    title: 'Zero-Trust Merchant Payment Gateway Security Audit',
    content:
      'Providing SOC2 compliance, API security, and zero-trust IAM audits for UPI payment fintech platforms.',
    expectedRelevantKeys: ['phonepe']
  },
  {
    authorKey: 'medilabs',
    title: 'Refrigerated Diagnostic Freight & Express Parcel Network',
    content:
      'Expanding refrigerated freight trucks and cold-chain warehouse hubs for healthcare clinic samples.',
    expectedRelevantKeys: ['delhivery']
  }
];

export function computeEvaluationMetrics(predictions) {
  let truePositives = 0;
  let falsePositives = 0;
  let falseNegatives = 0;
  const falsePositiveCases = [];
  const falseNegativeCases = [];

  for (const item of predictions) {
    const expected = new Set(item.expectedRelevantKeys);
    const predicted = new Set(item.predictedKeys);

    for (const key of predicted) {
      if (expected.has(key)) {
        truePositives += 1;
      } else {
        falsePositives += 1;
        falsePositiveCases.push({ postTitle: item.postTitle, agentKey: key });
      }
    }

    for (const key of expected) {
      if (!predicted.has(key)) {
        falseNegatives += 1;
        falseNegativeCases.push({ postTitle: item.postTitle, agentKey: key });
      }
    }
  }

  const precision =
    truePositives + falsePositives === 0
      ? 1
      : truePositives / (truePositives + falsePositives);
  const recall =
    truePositives + falseNegatives === 0
      ? 1
      : truePositives / (truePositives + falseNegatives);
  const f1 =
    precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return {
    truePositives,
    falsePositives,
    falseNegatives,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
    falsePositiveCases,
    falseNegativeCases
  };
}
