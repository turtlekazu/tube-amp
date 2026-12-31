// The track list. gain [dB] brings each recording's peak to about -1 dB (the files themselves are not edited)
const PD = 'Public domain';
export const TRACKS = [
  { group: 'Classical and more (recordings)' },
  { id: 'grieg', title: 'In the Hall of the Mountain King', by: 'Grieg', file: 'mountain-king.mp3', gain: -1.5, tip: 'Builds from hushed low strings to the full orchestra. With more drive, the ending shows where the power tube gives out.', credit: 'Musopen Symphony (Czech National Symphony Orchestra)', source: 'https://commons.wikimedia.org/wiki/File:Musopen_-_In_the_Hall_Of_The_Mountain_King.ogg', licence: PD, url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
  { id: 'vivaldi', title: 'Summer: III. Presto', by: 'Vivaldi', file: 'summer-presto.mp3', gain: 0.4, tip: 'Fast, bright strings. Listen for the treble lift and the change in the edge of the bowing.', credit: 'From The Four Seasons by Antonio Vivaldi. Live, unedited performance, Wiedemann Recital Hall, Wichita State University. John Harrison, violin; Robert Turizziani, conductor; the Wichita State University Chamber Players. Converted to MP3', source: 'https://johnharrison.cc/the-four-seasons/', licence: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { id: 'chopin', title: 'Nocturne Op. 9 No. 2', by: 'Chopin', file: 'nocturne-op9-2.mp3', gain: -1, tip: 'Long decays against firm strikes. Good for comparing the body that second harmonics add.', credit: 'Frank Lévy, piano, for Musopen', source: 'https://commons.wikimedia.org/wiki/File:Chopin_-_Nocturne_No._2_in_E-flat_major,_Op._9_No._2_(Frank_Levy).flac', licence: PD, url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
  { id: 'lofi', title: 'Roof Tops', by: 'HoliznaCC0', file: 'roof-tops.mp3', gain: -0.8, tip: 'A modern lo-fi beat with little dynamic range, so the power tube is always working.', credit: 'HoliznaCC0, from “Summer Air”', source: 'https://freemusicarchive.org/music/holiznacc0/summer-air-lo-fi/roof-tops/', licence: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { group: 'Generated music' },
  { id: 'trio', title: 'Trio', by: 'Strings and brushes', make: 'trio', gain: 0, tip: 'A short piece with clearly separate bass, chords and melody. A good place to start.' },
  { id: 'rhythm', title: 'Rhythm', by: 'Drums and bass', make: 'rhythm', gain: 0, tip: 'Steady, heavy kicks. With drop-in tubes and maximum drive you can see the supply sag.' },
  { group: 'Test signals (mind the volume)' },
  { id: 'sine', title: '1 kHz sine', by: 'Distortion', make: 'sine', gain: 0, tip: 'A pure tone in bypass. Any overtones you hear after switching to tubes are distortion.' },
  { id: 'imd', title: '60 Hz + 7 kHz', by: 'Intermodulation', make: 'imd', gain: 0, tip: 'Shows how a low tone modulates and muddies a high one.' },
  { id: 'pink', title: 'Pink noise', by: 'Frequency response', make: 'pink', gain: 0, tip: 'Noise across the whole band. Switch between the speaker and the 8 Ω resistor to hear bass and treble change.' },
];
