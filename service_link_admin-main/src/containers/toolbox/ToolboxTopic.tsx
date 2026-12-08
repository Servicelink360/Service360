import React from 'react';

/** Inline Lucide paths — CRA/webpack 3 cannot load lucide-react ESM. */
type IconProps = { className?: string };

function Svg({ children, className }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

function IconFootprints(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z" />
      <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z" />
      <path d="M16 17h4" />
      <path d="M4 13h4" />
    </Svg>
  );
}

function IconFlame(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
    </Svg>
  );
}

function IconMoon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </Svg>
  );
}

function IconBan(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m4.9 4.9 14.2 14.2" />
    </Svg>
  );
}

function IconThermometer(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z" />
    </Svg>
  );
}

function IconBug(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m8 2 1.88 1.88" />
      <path d="M14.12 3.88 16 2" />
      <path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1" />
      <path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6" />
      <path d="M12 20v-9" />
      <path d="M6.53 9C4.6 8.8 3 7.1 3 5" />
      <path d="M6 13H2" />
      <path d="M3 21c0-2.1 1.7-3.9 3.8-4" />
      <path d="M20.97 5c0 2.1-1.6 3.8-3.5 4" />
      <path d="M22 13h-4" />
      <path d="M17.2 17c2.1.1 3.8 1.9 3.8 4" />
    </Svg>
  );
}

function IconHardHat(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5" />
      <path d="M14 6a6 6 0 0 1 6 6v3" />
      <path d="M4 15v-3a6 6 0 0 1 6-6" />
      <rect x="2" y="15" width="20" height="4" rx="1" />
    </Svg>
  );
}

function IconClipboardCheck(props: IconProps) {
  return (
    <Svg {...props}>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="m9 14 2 2 4-4" />
    </Svg>
  );
}

function IconScale(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="M7 21h10" />
      <path d="M12 3v18" />
      <path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </Svg>
  );
}

function IconShieldAlert(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </Svg>
  );
}

function IconHeartPulse(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      <path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27" />
    </Svg>
  );
}

function IconCarFront(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8" />
      <path d="M7 14h.01" />
      <path d="M17 14h.01" />
      <rect width="18" height="8" x="3" y="10" rx="2" />
      <path d="M5 18v2" />
      <path d="M19 18v2" />
    </Svg>
  );
}

function IconMapPin(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </Svg>
  );
}

function IconMessageCircleWarning(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </Svg>
  );
}

function IconClipboardList(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </Svg>
  );
}

type TopicColor = 'green' | 'red' | 'amber' | 'blue' | 'purple' | 'cyan';
type TopicIcon = (props: IconProps) => JSX.Element;

const topicIcons: Record<string, { icon: TopicIcon; color: TopicColor }> = {
  'slips, trips and falls': { icon: IconFootprints, color: 'amber' },
  'fire safety': { icon: IconFlame, color: 'red' },
  fatigue: { icon: IconMoon, color: 'purple' },
  'drugs and alcohol': { icon: IconBan, color: 'red' },
  'cold and flu': { icon: IconThermometer, color: 'cyan' },
  'infectious diseases': { icon: IconBug, color: 'cyan' },
  'safe plant and equipment': { icon: IconHardHat, color: 'amber' },
  'safe work method statements': { icon: IconClipboardCheck, color: 'green' },
  'whs duties': { icon: IconScale, color: 'blue' },
  'risk management': { icon: IconShieldAlert, color: 'amber' },
  'return to work': { icon: IconHeartPulse, color: 'green' },
  'safe driving': { icon: IconCarFront, color: 'blue' },
  'working at external locations': { icon: IconMapPin, color: 'blue' },
  'workplace bullying': { icon: IconMessageCircleWarning, color: 'purple' },
};

function resolveTopicConfig(topic: string): { icon: TopicIcon; color: TopicColor } {
  const key = topic.trim().toLowerCase();
  if (topicIcons[key]) return topicIcons[key];

  if (/slip|trip|fall/.test(key)) return topicIcons['slips, trips and falls'];
  if (/fire/.test(key)) return topicIcons['fire safety'];
  if (/fatigue/.test(key)) return topicIcons.fatigue;
  if (/drug|alcohol/.test(key)) return topicIcons['drugs and alcohol'];
  if (/cold|flu/.test(key)) return topicIcons['cold and flu'];
  if (/infect|disease|bio/.test(key)) return topicIcons['infectious diseases'];
  if (/plant|equipment|hard.?hat|ppe|height|helmet/.test(key)) {
    return topicIcons['safe plant and equipment'];
  }
  if (/swms|method statement|safe work/.test(key)) {
    return topicIcons['safe work method statements'];
  }
  if (/whs|ohs|dut/.test(key)) return topicIcons['whs duties'];
  if (/risk|hazard|incident/.test(key)) return topicIcons['risk management'];
  if (/return to work|recovery/.test(key)) return topicIcons['return to work'];
  if (/driv|vehicle|transport/.test(key)) return topicIcons['safe driving'];
  if (/external|off.?site|map|location|site safety/.test(key)) {
    return topicIcons['working at external locations'];
  }
  if (/bully|harass|psychosocial/.test(key)) return topicIcons['workplace bullying'];

  return { icon: IconClipboardList, color: 'green' };
}

export function ToolboxTopic({ topic }: { topic: string }) {
  const config = resolveTopicConfig(topic || '');
  const Icon = config.icon;

  return (
    <div className="tb-topic">
      <span className={`tb-topic-icon tb-topic-icon--${config.color}`} aria-hidden="true">
        <Icon />
      </span>
      <span className="tb-topic-name">{topic}</span>
    </div>
  );
}
