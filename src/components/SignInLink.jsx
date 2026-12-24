import { Link, useLocation } from 'react-router-dom';

/** Goes to the sign in page, and back to this page afterwards */
const SignInLink = ({ to = '/login', children, ...props }) => {
    const location = useLocation();
    return <Link to={to} state={{ from: location }} {...props}>{children}</Link>;
};

export default SignInLink;
