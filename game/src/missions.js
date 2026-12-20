// The three sorties. Each is a ring course out of the home field and back
// to a landing; later sorties trade fuel and weather for score.

export const MISSIONS = [
  {
    id: 1,
    name: 'Dawn Circuit',
    brief: 'Five gates over the home islands. Learn the aeroplane, mind the throttle, bring her back to the strip.',
    rings: 5, fuel: 100, wind: 0, lowBand: false, parTime: 300, courseSeed: 1103,
  },
  {
    id: 2,
    name: 'Island Slalom',
    brief: 'Eight low gates threaded along the coasts. The sea is close and the rocks are closer.',
    rings: 8, fuel: 88, wind: 2.2, lowBand: true, parTime: 420, courseSeed: 2717,
  },
  {
    id: 3,
    name: 'Dusk Delivery',
    brief: 'Ten gates, a light tank and a gusting crosswind at the field. Every litre is a decision.',
    rings: 10, fuel: 72, wind: 4.6, lowBand: false, parTime: 540, courseSeed: 4099,
  },
];
