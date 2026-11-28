/**
 * The names CSS gives to colours: the 148 named colours, and the system
 * colours (which follow the operating system, not the theme). `transparent`
 * and `currentcolor` are left out on purpose — neither is a colour of its
 * own.
 * @module tests/theme/colorNames
 */

/** The named colours of CSS Color 4, a row of names a line. */
const NAMED = [
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue',
  'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk',
  'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki',
  'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen',
  'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue',
  'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro',
  'ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo',
  'ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan',
  'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen',
  'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen',
  'linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple',
  'mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred',
  'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab',
  'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip',
  'peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue',
  'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue',
  'slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet',
  'wheat white whitesmoke yellow yellowgreen',
];

/** System colours. */
const SYSTEM = [
  'accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas',
  'canvastext field fieldtext graytext highlight highlighttext linktext mark marktext',
  'selecteditem selecteditemtext visitedtext',
];

/** Every name, lower case. @type {ReadonlyArray<string>} */
export const COLOR_NAMES = Object.freeze([...NAMED, ...SYSTEM].join(' ').split(' '));
