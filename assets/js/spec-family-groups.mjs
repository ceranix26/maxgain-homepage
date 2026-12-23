// Navigation only. The catalog's original family keys stay intact in filters and shared URLs.
// The final category also catches new families until their grouping has been reviewed.
const categories = [
  ['커패시터', 'Capacitors', [
    'MLCC',
    'Single-Layer Capacitor',
    '알루미늄 전해 커패시터 - 방사형 리드'
  ]],
  ['저항기', 'Resistors', [
    'Chip Resistor',
    '후막 저항기 - SMD',
    '박막 저항기 - SMD',
    '트리머 저항기 - 스루 홀'
  ]],
  ['RF · 안테나', 'RF & antennas', [
    'RF Filter',
    'RF 및 무선',
    'RF Balun',
    'RF Balun Filter',
    'RF Coupler',
    'Antenna',
    'Diplexer / Triplexer',
    'NFC/RFID 트랜스폰더 코일',
    'RF MOSFET 트랜지스터'
  ]],
  ['인덕터 · EMI', 'Inductors & EMI', [
    'RF 인덕터 - SMD',
    '파워 인덕터 - SMD',
    'Inductor',
    '페라이트 비드',
    '공통 모드 초크 / 필터',
    'EMI Filter'
  ]],
  ['커넥터 · 케이블', 'Connectors & cables', [
    '헤더 및 와이어 하우징',
    'USB 커넥터',
    'FFC 및 FPC 커넥터',
    'FFC / FPC 점퍼 케이블',
    'RF 케이블 어셈블리',
    '모듈 커넥터 / 이더넷 커넥터',
    '보드-보드 및 메자닌 커넥터',
    'D-Sub 표준 커넥터',
    'PCI 익스프레스 / PCI 커넥터'
  ]],
  ['반도체 · 메모리', 'Semiconductors & memory', [
    '8 비트 마이크로컨트롤러 - MCU',
    'EEPROM',
    '집적 회로(IC)',
    'MOSFET',
    'NOR 플래시',
    '로그 증폭기',
    '감시 회로',
    '버퍼 및 라인 드라이버',
    '신호 컨디셔닝',
    '위상 고정 루프 - PLL',
    '클럭 발생기 및 지원 제품',
    '플립 플롭',
    'MEMS 발진기'
  ]],
  ['전원 · 다이오드', 'Power & diodes', [
    '선형 전압 레귤레이터',
    '스위칭 전압 조정기',
    'LDO 전압 레귤레이터',
    '쇼트키 다이오드 및 정류기',
    '소신호 스위칭 다이오드',
    'PIN 다이오드'
  ]],
  ['보호소자 · 퓨즈', 'Circuit protection & fuses', [
    'ESD 보호 다이오드/TVS 다이오드',
    '표면 장착 퓨즈',
    '카트리지 퓨즈',
    '퓨즈 클립',
    'NTC 서미스터'
  ]],
  ['LED · 기타 부품', 'LEDs & other parts', [
    '단일 색상 LED',
    'LED 조명 드라이버 IC',
    'LED 조명 파이프',
    '코인셀 배터리 홀더',
    '원통형 배터리 접점, 클립, 홀더 및 스프링',
    '토글 스위치',
    'DC 팬'
  ]]
];

const categoryIndex = new Map(categories.flatMap(([, , keys], index) =>
  keys.map(key => [key, index])));

export function groupFamilies(options, english = false) {
  const groups = categories.map(([ko, en], index) => ({ index, label: english ? en : ko, options: [] }));
  for (const option of options) {
    const index = categoryIndex.get(option.value) ?? groups.length - 1;
    groups[index].options.push(option);
  }
  return groups.filter(group => group.options.length);
}
