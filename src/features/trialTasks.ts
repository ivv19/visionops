export type TrialTask = {
  requirement: string;
  suggestion: string;
};

// Only the bundled catalog passes asset IDs. User filenames never select tasks.
export const trialTasks: Readonly<Record<string, TrialTask>> = {
  'warehouse-original.png': {
    requirement: '两个入口和门前地面是否都在画面内，能否分清门边界？',
    suggestion: '退后取景，拍全两扇门及门前地面，保留门框两侧。',
  },
  'depth-aisle.webp': {
    requirement: '能否沿两侧黄线看清通道边界，并辨认左侧纸箱的位置？',
    suggestion: '从通道正面拍全两侧黄线，保留左侧纸箱与通道的位置关系。',
  },
  'lowlight-dock.webp': {
    requirement: '能否看清装卸口左边的货物与地面黄线之间的间距？',
    suggestion: '补亮装卸口左侧，拍全货物底边和相邻地面黄线。',
  },
  'equipment-01.webp': {
    requirement: '能否读全铭牌下方的电压值和频率值，分清各自的单位？',
    suggestion: '正对电机铭牌拍摄，避开反光，拍清 V 和 Hz 两栏的完整数值。',
  },
  'equipment-02.webp': {
    requirement: '能否读全 TYP 一行的型号，并分清相邻的数字与字母？',
    suggestion: '正对机件铭牌补光，拍清 TYP 整行，保留型号末尾字符。',
  },
  'equipment-03.webp': {
    requirement: '能否区分上下两段刻度，读出两根指针所指的数值与单位？',
    suggestion: '靠近温压表重新对焦，正对表面拍清两根指针、刻度和单位。',
  },
  'equipment-04.webp': {
    requirement: '能否同时辨认压力表的指针位置和下方的设备名称？',
    suggestion: '正对压力表对焦，拍全刻度、指针和下方标有设备名称的铭牌。',
  },
  'infrastructure-01.webp': {
    requirement: '井盖外圈是否完整入镜，四周与路面的接缝是否可见？',
    suggestion: '从上方拍全圆形井盖，四周各留一圈路面，拍清接缝。',
  },
  'infrastructure-02.webp': {
    requirement: '能否从近到远辨认沟底，以及沟底与两侧边沿的交界？',
    suggestion: '从沟边安全位置顺光拍摄，拍清沟底和两侧边沿的交界。',
  },
  'infrastructure-03.webp': {
    requirement: '能否分清消防栓正面和两侧接口的边缘与盖帽轮廓？',
    suggestion: '对准消防栓接口重新对焦，拍清正面和两侧盖帽的边缘。',
  },
  'infrastructure-04.webp': {
    requirement: '两块盖板之间的拼缝和四个提孔是否都可辨认？',
    suggestion: '从上方拍全两块通信井盖，保留中间拼缝及四个提孔。',
  },
  'masonry-01.jpg': {
    requirement: '能否看清红砖之间横向和竖向灰缝的交接位置？',
    suggestion: '正对红砖墙取景，靠近拍清横竖灰缝交接处和相邻砖边。',
  },
  'masonry-02.jpg': {
    requirement: '能否辨认表层覆盖范围，并从门窗等参照物定位这片墙面？',
    suggestion: '补一张带门窗或墙角的全景，标出这片砖面在整面墙上的位置。',
  },
  'masonry-03.jpg': {
    requirement: '两处红色门洞、拱顶砖和中间墙段是否都完整入镜？',
    suggestion: '退后正对外墙，拍全两处红门、门洞上方的拱砖和中间墙段。',
  },
  'masonry-04.jpg': {
    requirement: '能否定位门左侧的裂缝，并在同一平面看到可读的比例尺？',
    suggestion: '保留门侧全景，另拍裂缝近照，比例尺与墙面贴齐并拍清刻度。',
  },
};
