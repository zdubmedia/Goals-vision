// Plain-English definitions shown in tooltips and the glossary drawer.

export interface Term {
  label: string;
  technical?: string;
  plain: string;
}

export const GLOSSARY = {
  spend: { label: 'Total spend', technical: 'Amount spent (USD)', plain: 'What was paid to Facebook and Instagram to show the ads.' },
  reach: {
    label: 'People reached',
    technical: 'Reach',
    plain: 'How many different people saw an ad at least once. Each person is counted once, even if they saw the ad several times.',
  },
  impressions: { label: 'Ad views', technical: 'Impressions', plain: 'How many times the ads were shown on screen, counting repeat views.' },
  results: {
    label: 'Website visits',
    technical: 'Landing page views (LPVs)',
    plain: 'People who clicked an ad and waited for the class registration page to fully load. This is the main goal of these ads.',
  },
  costPerResult: {
    label: 'Cost per website visit',
    technical: 'Cost per result (spend ÷ landing page views)',
    plain: 'Spend divided by website visits. Lower is better.',
  },
  linkClicks: {
    label: 'Clicks to website',
    technical: 'Link clicks',
    plain: 'Clicks on the ad that lead to the website. Some people click but leave before the page loads, so this is a bit higher than website visits.',
  },
  clicksAll: {
    label: 'All clicks',
    technical: 'Clicks (all)',
    plain: 'Every click on the ad, including likes, comments, "see more" and profile clicks, not just clicks to the website.',
  },
  linkCtr: {
    label: 'Click rate',
    technical: 'Link CTR (link clicks ÷ impressions)',
    plain: 'Out of every 100 times the ad was shown, how many times someone clicked through to the website. Higher is better.',
  },
  ctrAll: { label: 'All-click rate', technical: 'CTR (all)', plain: 'All clicks of any kind divided by ad views.' },
  cpc: { label: 'Cost per click', technical: 'CPC (cost per link click)', plain: 'Spend divided by clicks to the website.' },
  cpm: { label: 'Cost per 1,000 views', technical: 'CPM', plain: 'What it cost to show the ads 1,000 times. A measure of how expensive the audience is.' },
  frequency: {
    label: 'Times seen per person',
    technical: 'Frequency (impressions ÷ reach)',
    plain: 'On average, how many times each person saw the ad. Above about 2.5, people start tuning it out.',
  },
  bookings: {
    label: 'Estimated bookings',
    technical: 'Seats sold, from registration-page screenshots',
    plain: 'Seats that sold during this period, worked out from the "seats left" on the registration pages. This counts every booking, not only people who came from the ads.',
  },
  revenue: { label: 'Class fees', technical: 'Seats sold × class price', plain: 'Seats sold multiplied by the class price. This is money taken in, before PMT’s costs.' },
  profit: {
    label: 'PMT profit',
    technical: 'Class fees × profit margin',
    plain: 'What PMT keeps from class fees after its own costs (instructors, range, bikes and so on). PMT’s margin is about 14%, so a $425 class leaves about $59.50 of profit.',
  },
  adShare: {
    label: 'Sign-ups from the ads',
    plain: 'How many of the sign-ups we credit to the ads. Until the Meta Pixel tracks sign-ups, nobody can see which students came from an ad, so this is a careful guess you can change with the slider.',
  },
  breakEven: {
    label: 'Break-even',
    plain: 'How many students the ads need to bring in so that PMT’s profit on them covers what the ads cost.',
  },
  newFollowers: {
    label: 'New followers',
    technical: 'Follows (Business Suite Insights, Instagram + Facebook)',
    plain: 'Everyone who started following PMT on Instagram or Facebook in these dates, from the ads or on their own.',
  },
  adFollows: {
    label: 'Follows credited to the ads',
    technical: 'Follows or likes (per ad, Facebook + Instagram)',
    plain: 'Follows Meta ties straight to someone seeing an ad. People who see an ad and follow later aren’t counted here, so the ads’ real effect is bigger. Ads Manager’s stricter count (Instagram follows + Facebook likes) is a little lower.',
  },
  adVisits: {
    label: 'Visits to the pages',
    technical: 'Results: Profile and Page visits',
    plain: 'Taps from an ad to PMT’s Instagram profile or Facebook Page. This is what the follower ads are built to get, because the follow happens on the page.',
  },
  costPerVisit: { label: 'Cost per visit', technical: 'Cost per result', plain: 'Ad spend divided by visits to the pages. The lower, the better.' },
  netFollowers: {
    label: 'New followers (net)',
    technical: 'Follows minus unfollows',
    plain: 'Everyone who started following PMT on Instagram or Facebook, minus the few who stopped.',
  },
  interested: {
    label: 'People who asked about a class',
    plain: 'Real people who messaged or commented asking about classes, prices, dates or locations. Counted by hand from PMT’s inbox and comments.',
  },
  costPerFollower: {
    label: 'Cost per follower',
    technical: 'Ad spend ÷ new followers',
    plain: 'What the ads cost for each new follower. The lower, the better.',
  },
  adViews: { label: 'Ad views', technical: 'Views (ad results)', plain: 'How many times the follower ads were seen.' },
  messagers: {
    label: 'People who messaged',
    technical: 'Messaging contacts / conversations started',
    plain: 'People who sent PMT a message on Instagram or Facebook. These are often the closest to booking.',
  },
  igProfileVisits: {
    label: 'Instagram profile visits from ads',
    technical: 'Instagram profile visits',
    plain: 'People who tapped through from an ad to PMT’s Instagram profile, a sign they wanted to know more.',
  },
  postEngagements: {
    label: 'Engagement on the ads',
    technical: 'Post engagements',
    plain: 'Likes, comments, shares, saves and clicks on the ads themselves.',
  },
  profileVisits: { label: 'Profile visits', technical: 'Profile visits', plain: 'Times people opened the Instagram profile or Facebook Page.' },
  linkTaps: {
    label: 'Bio link taps',
    technical: 'External link taps',
    plain: 'Taps on the website link in the Instagram bio, people heading from Instagram to the registration site.',
  },
  interactions: { label: 'Engagement', technical: 'Content interactions', plain: 'Likes, comments, shares, saves and replies.' },
  followers: { label: 'New followers', technical: 'Net follows', plain: 'New followers minus people who unfollowed.' },
  lift: { label: 'Lift', plain: 'How much higher a number is during the ads than in the same length of time before them.' },
} satisfies Record<string, Term>;

export type TermKey = keyof typeof GLOSSARY;
