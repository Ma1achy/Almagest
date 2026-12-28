export const bareQuery = ({ seed, change, view }) => '?menu=0' + Object.entries({ seed, how: change, view }).filter(([, v]) => v).map(([k, v]) => '&' + k + '=' + encodeURIComponent(v)).join('');
