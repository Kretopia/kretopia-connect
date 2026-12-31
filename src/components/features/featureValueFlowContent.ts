import type { FeatureValueFlowContent } from "./FeatureValueFlow";

/** Sections II and III of the public face of each feature page: the same words as the public site. */
export const EVENTS_VALUE_FLOW: FeatureValueFlowContent = {
  value: {
        title: "Be in the room,",
        accent: "not just online.",
        side: "Some of the best creative work starts at a table, not in a thread.",
        creative: {
          heading: "Find your people in a room.",
          rows: [
            { icon: "events", title: "See what's on", text: "Workshops, meetups, jams, screenings and premieres, free or paid." },
            { icon: "check", title: "Save your spot", text: "RSVP in a tap." },
            { icon: "generate", title: "Host your own", text: "Describe it in a sentence. Kreto drafts the listing, you edit it." },
          ],
        },
        company: {
          heading: "Put your work in front of the crowd.",
          rows: [
            { icon: "events", title: "Host a workshop, screening or premiere", text: "List it where creative people already look." },
            { icon: "location", title: "Price and place up front", text: "Every listing shows the date, the place and whether it's free or paid." },
            { icon: "people", title: "Meet the community in person", text: "Be where the people you want to work with show up." },
          ],
        },
      },
  flow: {
        title: "From finding an event",
        accent: "to your pass.",
        side: "Look at the details first. Take part when you are ready.",
        label: "How Events work, step by step",
        steps: [
          { id: "discover", icon: "events", title: "Find an event", summary: "Browse what is coming", action: "Browse upcoming events and the categories that fit you.", outcome: "Browsing is public." },
          { id: "detail", icon: "info", title: "Open the event", summary: "Schedule, host, place", action: "Check the schedule, the host, the location and how many places are left.", outcome: "The conditions are shown before you commit." },
          { id: "choose", icon: "list", title: "Choose how to take part", summary: "Guest, member or external", action: "Read the booking block and the route the event offers.", outcome: "Each event offers its own route." },
          { id: "rsvp", icon: "check", title: "RSVP or book", summary: "Use the method offered", action: "RSVP or book with the method the event offers.", outcome: "Some events ask for payment or an external RSVP." },
          { id: "pass", icon: "calendar", title: "Your pass", summary: "Once it is confirmed", action: "Open your confirmation or guest pass after your RSVP is confirmed.", outcome: "No confirmation, no pass." },
        ],
      },
  closing: { lead: "Find your next", phrases: ["creative moment.", "workshop.", "meetup."], text: "Browse for free. Join Kretopia to save your spot and host." },
};

export const SEARCH_VALUE_FLOW: FeatureValueFlowContent = {
  value: {
      title: "Less guessing,",
      accent: "more of what exists.",
      side: "Search points you to the right place, then gets out of the way.",
      creative: {
        heading: "Find your next collaborator, gig or room.",
        rows: [
          { icon: "people", title: "Meet the right people", text: "Search by skill, role or city and open a public Passport." },
          { icon: "scout", title: "Spot the opportunities", text: "Jobs, projects and collaborations, with a way into Scout for more." },
          { icon: "events", title: "See what’s on", text: "Workshops, meetups and screenings that match your search." },
        ],
      },
      company: {
        heading: "See who is out there before you commit.",
        rows: [
          { icon: "people", title: "Find professionals by skill", text: "Search by skill, role or city and read real Passports." },
          { icon: "info", title: "Neutral results", text: "Results are grouped and labelled. Nobody is ranked or scored." },
          { icon: "brief", title: "Take it further", text: "Post an opportunity when you know what you need." },
        ],
      },
    },
  flow: {
      title: "From a few words",
      accent: "to the right page.",
      side: "Nothing is redirected behind your back. You see the mix, then you choose.",
      label: "How Search works, step by step",
      steps: [
        { id: "type", icon: "search", title: "Type a search", summary: "A skill, a role or a city", action: "Write a few words in the search box. Your query stays visible and editable.", outcome: "Searching is public." },
        { id: "narrow", icon: "list", title: "Narrow it", summary: "By family", action: "Keep All, or pick Opportunities, People or Events.", outcome: "Families narrow the page. They are not other pages." },
        { id: "read", icon: "info", title: "Read the results", summary: "Grouped and neutral", action: "Each group says what it is, and each row says why it appears.", outcome: "Nobody is ranked or scored." },
        { id: "open", icon: "external-link", title: "Open what fits", summary: "A person, a gig or an event", action: "Open a public Passport, a listing or an event, or go on to Match, Scout or Events.", outcome: "Saving and connecting need an account." },
        { id: "none", icon: "check", title: "No exact match?", summary: "Next steps, not guesses", action: "Try a broader search or browse by role and skill.", outcome: "Search says so plainly and never invents a result." },
      ],
    },
  closing: { lead: "Find the people,", phrases: ["the gigs.", "the moments."], text: "Search is open to everyone. Join Kretopia to save and connect." },
};

export const STAGES_VALUE_FLOW: FeatureValueFlowContent = {
  value: {
      title: "Meet people by",
      accent: "actually talking.",
      side: "Whether you make the work or hire for it, the best introductions happen out loud.",
      creative: {
        heading: "Meet someone new every few minutes.",
        rows: [
          { icon: "timeline", title: "Speed Sessions", text: "Themed nights in video or audio. Five minutes each, then connect or save for later." },
          { icon: "microphone", title: "Open a room", text: "Host a live audio room for your community, or drop into someone else's." },
          { icon: "passport", title: "Stay in touch", text: "Everyone you meet stays reachable through their Passport." },
        ],
      },
      company: {
        heading: "Meet talent before the brief.",
        rows: [
          { icon: "people", title: "Talk, don't scroll", text: "Join a themed night and meet creatives through conversation, not a CV." },
          { icon: "soundstage", title: "Host your own room", text: "Run a live session for your community or your next project." },
          { icon: "headphones", title: "Replays", text: "Catch up on sessions when their hosts share them." },
        ],
      },
      note: "Scheduled meetups live in Events.",
    },
  flow: {
      title: "From a stage",
      accent: "to taking part.",
      side: "Pick the stage that fits. Each one has its own way in.",
      label: "How Stages work, step by step",
      steps: [
        { id: "enter", icon: "soundstage", title: "Open Stages", summary: "See what is live", action: "Open the live sessions and the kinds of stage on offer.", outcome: "Browsing is public." },
        { id: "choose", icon: "list", title: "Choose a stage", summary: "Or a speed session", action: "Open a curated stage, a speed session or backstage, where it applies.", outcome: "A closed or full session is shown as unavailable." },
        { id: "entry", icon: "profile", title: "Check the way in", summary: "Profile, invitation or session rules", action: "Check what the stage asks: a complete profile, an invitation or a session rule.", outcome: "Joining needs an account." },
        { id: "join", icon: "microphone", title: "Join or submit", summary: "Use the stage's own action", action: "Join, or submit, with the action that stage offers.", outcome: "Auditions stay private to the host." },
        { id: "outcome", icon: "check", title: "See the outcome", summary: "Recap where one is offered", action: "Open your speed-session recap where one is offered.", outcome: "Only hosts review auditions." },
      ],
    },
  closing: { lead: "Step into the room", phrases: ["when you are ready.", "to listen.", "to host."], text: "Create your Passport first. Then join, host or listen." },
};

export const MATCH_VALUE_FLOW: FeatureValueFlowContent = {
  value: {
      title: "Collaborators,",
      accent: "not cold DMs.",
      side: "Every suggestion comes with the reason you might click.",
      creative: {
        heading: "Find the people who get your work.",
        rows: [
          { icon: "people", title: "Say what you're looking for", text: "Skill, city, vibe or people you've already worked with." },
          { icon: "connection", title: "See why you match", text: "Each suggestion shows the shared context." },
          { icon: "chat", title: "Talk when it's mutual", text: "Messaging opens when interest goes both ways." },
        ],
      },
      company: {
        heading: "Build a team that fits.",
        rows: [
          { icon: "team", title: "Complementary skills", text: "Look for collaborators who round out your team." },
          { icon: "shield", title: "Real Passports", text: "Every card is a real creative with a Creative Passport." },
          { icon: "studio", title: "Straight into a project", text: "When it's a fit, start a Studio project together." },
        ],
      },
    },
  flow: {
      title: "From browsing",
      accent: "to a conversation.",
      side: "No fixed order. Skip anyone who is not relevant.",
      label: "How Match works, step by step",
      steps: [
        { id: "enter", icon: "match", title: "Open Match", summary: "Browse or grid", action: "Open the Browse deck or the Grid view.", outcome: "Browsing people is public." },
        { id: "discover", icon: "people", title: "Meet people", summary: "Profiles with context", action: "Browse profiles and professional context, use the filters and skip what does not fit.", outcome: "You decide who is worth a closer look." },
        { id: "fit", icon: "passport", title: "Review the fit", summary: "Open the work behind a profile", action: "Open a public Passport, or keep browsing.", outcome: "A Passport shows the work, not just a name." },
        { id: "connect", icon: "connection-request", title: "Ask to connect", summary: "Send a request", action: "Send a connection request to someone you would like to work with.", outcome: "Connecting needs an account." },
        { id: "connected", icon: "chat", title: "Talk", summary: "Once you are connected", action: "Open a conversation with the people you are connected to.", outcome: "Check your connection status before you write." },
      ],
    },
  closing: { lead: "Find your people,", phrases: ["one Passport at a time.", "when it's mutual."], text: "Join Kretopia to get your deck." },
};
