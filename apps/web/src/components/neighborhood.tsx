export default function Neighborhood() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 580 415"
      fill="none"
      className="w-full"
    >
      <defs>
        <g id="window">
          <rect width="51" height="66" fill="#144d45" />
          <path d="M24 0v66M0 19h51" stroke="#fcdea9" strokeWidth="3" />
          <path d="M4 59V23h17zM28 58V23h18z" fill="#609784" />
        </g>
        <g id="tree">
          <path d="M0 0v-97" stroke="#193f3a" strokeWidth="6" />
          <ellipse cy="-111" rx="34" ry="61" fill="#1b644e" />
          <ellipse cx="-25" cy="-73" rx="24" ry="35" fill="#3d8060" />
          <path
            d="M0 -33v-102M0 -69l-25 -20M0 -95l15 -16"
            stroke="#143f35"
            strokeWidth="3"
          />
        </g>
      </defs>
      <circle cx="404" cy="124" r="94" fill="#f8bd60" />
      <path
        d="M0 230h102v-51h63v88h219v-71h87v-39h50v92h59v166H0"
        fill="#b8cdbc"
      />
      <path d="M0 303l126 -59 105 55v110H0" fill="#ea926b" />
      <path d="M0 303l126 -59 105 55" stroke="#134f40" strokeWidth="9" />
      <path d="M164 405V84h203v321" fill="#fff2ce" />
      <path d="M367 84l72 41v280h-72" fill="#e59a68" />
      <path d="M152 83h221l74 42" stroke="#173e36" strokeWidth="9" />
      <path d="M195 78V40h78v38" fill="#eda27c" />
      <path d="M258 41v-23m-14 8h43" stroke="#17493b" strokeWidth="4" />
      {[106, 204].map((y, i) => (
        <g key={y} transform={"translate(183 " + y + ")"}>
          <use href="#window" />
          <use href="#window" x="58" />
          <use href="#window" x="116" />
          <path d="M-16 70h195" stroke="#dc764d" strokeWidth="10" />
          <path d="M-12 65V44h186v21" stroke="#183f39" strokeWidth="3" />
          {Array.from({ length: 15 }, (_, k) => (
            <path
              key={k}
              d={"M" + (k * 12 - 3) + " 44v21"}
              stroke="#183f39"
              strokeWidth="2"
            />
          ))}
          <g transform={"translate(" + (i ? 123 : 30) + " 0)"}>
            <path d="M0 43q-20-45 8-14Q8 -5 18 30Q48 -3 25 44" fill="#4e8456" />
            <path d="M0 35h25l-4 11H4" fill="#d9633a" />
          </g>
        </g>
      ))}
      <path d="M226 399v-51a40 40 0 0 1 80 0v51" fill="#13483c" />
      <use href="#window" x="63" y="305" />
      <use href="#window" x="386" y="231" />
      <path d="M438 310l82 -52 60 36v120H438" fill="#f8e1ac" />
      <use href="#tree" x="142" y="393" />
      <use href="#tree" x="474" y="397" />
      <use href="#tree" x="542" y="409" />
      <path d="M0 397q130 -21 244 0t336 -5v23H0" fill="#235648" />
      <path
        d="M66 115q12 -2 19 7 3 -12 18 -14M95 86q12 -2 19 7 3 -12 18 -14"
        stroke="#235648"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
